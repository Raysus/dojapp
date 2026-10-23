import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthorizationService } from '../authorization/authorization.service';
import { emptyToNull } from '../events/events.util';
import { parseDay } from '../finance/finance.util';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateLessonPlanDto,
  SetClassPlanDto,
  UpdateLessonPlanDto,
} from './dto/lesson-plans.dto';
import {
  cleanBlocks,
  readBlocks,
  slotMinutes,
  totalMinutes,
  type LessonBlock,
} from './lesson-plans.logic';

const day = (date: Date) => date.toISOString().slice(0, 10);

export type LessonPlanView = {
  id: string;
  title: string;
  focus: string | null;
  blocks: LessonBlock[];
  totalMinutes: number;
  updatedAt: string;
  timesUsed: number;
  lastUsed: string | null;
};

type PlanRow = {
  id: string;
  title: string;
  focus: string | null;
  blocks: Prisma.JsonValue;
  updatedAt: Date;
};

function toView(
  row: PlanRow,
  usage?: { times: number; last: Date | null },
): LessonPlanView {
  const blocks = readBlocks(row.blocks);
  return {
    id: row.id,
    title: row.title,
    focus: row.focus,
    blocks,
    totalMinutes: totalMinutes(blocks),
    updatedAt: row.updatedAt.toISOString(),
    timesUsed: usage?.times ?? 0,
    lastUsed: usage?.last ? day(usage.last) : null,
  };
}

@Injectable()
export class LessonPlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) {}

  async list(dojoId: string, requesterId: string) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    const [rows, usage] = await Promise.all([
      this.prisma.lessonPlan.findMany({
        where: { dojoId, archivedAt: null },
        orderBy: [{ updatedAt: 'desc' }],
      }),
      this.prisma.classPlanDay.groupBy({
        by: ['planId'],
        where: { dojoId },
        _count: { _all: true },
        _max: { date: true },
      }),
    ]);
    const byPlan = new Map(
      usage.map((u) => [u.planId, { times: u._count._all, last: u._max.date }]),
    );
    return rows.map((row) => toView(row, byPlan.get(row.id)));
  }

  async create(dojoId: string, requesterId: string, dto: CreateLessonPlanDto) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    const row = await this.prisma.lessonPlan.create({
      data: {
        dojoId,
        title: this.title(dto.title),
        focus: emptyToNull(dto.focus),
        blocks: cleanBlocks(dto.blocks),
        createdById: requesterId,
      },
    });
    return toView(row);
  }

  async update(
    dojoId: string,
    planId: string,
    requesterId: string,
    dto: UpdateLessonPlanDto,
  ) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    await this.findPlan(dojoId, planId);
    const data: Prisma.LessonPlanUpdateInput = {};
    if (dto.title !== undefined) data.title = this.title(dto.title);
    if (dto.focus !== undefined) data.focus = emptyToNull(dto.focus);
    if (dto.blocks) data.blocks = cleanBlocks(dto.blocks);
    const row = await this.prisma.lessonPlan.update({
      where: { id: planId },
      data,
    });
    return toView(row);
  }

  /** Archive so past classes keep showing what was taught. */
  async archive(dojoId: string, planId: string, requesterId: string) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    await this.findPlan(dojoId, planId);
    await this.prisma.lessonPlan.update({
      where: { id: planId },
      data: { archivedAt: new Date() },
    });
    return { ok: true };
  }

  async classPlan(
    dojoId: string,
    requesterId: string,
    date: string,
    slotId = '',
  ) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
      throw new BadRequestException('Fecha inválida');
    const [current, history, slot] = await Promise.all([
      this.prisma.classPlanDay.findUnique({
        where: { dojoId_slotId_date: { dojoId, slotId, date: parseDay(date) } },
        include: { plan: true },
      }),
      this.prisma.classPlanDay.findMany({
        where: { dojoId, slotId, date: { lt: parseDay(date) } },
        orderBy: { date: 'desc' },
        take: 5,
        include: { plan: { select: { id: true, title: true } } },
      }),
      slotId
        ? this.prisma.classSlot.findFirst({
            where: { id: slotId, dojoId },
            select: { startTime: true, endTime: true },
          })
        : null,
    ]);
    return {
      date,
      slotId,
      classMinutes: slot ? slotMinutes(slot.startTime, slot.endTime) : null,
      plan: current ? toView(current.plan) : null,
      history: history.map((h) => ({
        date: day(h.date),
        planId: h.plan.id,
        title: h.plan.title,
      })),
    };
  }

  async setClassPlan(
    dojoId: string,
    requesterId: string,
    dto: SetClassPlanDto,
  ) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    const slotId = dto.slotId?.trim() ?? '';
    if (slotId) {
      const slot = await this.prisma.classSlot.findFirst({
        where: { id: slotId, dojoId },
        select: { id: true },
      });
      if (!slot) throw new NotFoundException('La clase no existe');
    }
    const key = {
      dojoId_slotId_date: { dojoId, slotId, date: parseDay(dto.date) },
    };
    if (!dto.planId) {
      await this.prisma.classPlanDay.deleteMany({
        where: key.dojoId_slotId_date,
      });
    } else {
      await this.findPlan(dojoId, dto.planId);
      await this.prisma.classPlanDay.upsert({
        where: key,
        create: { ...key.dojoId_slotId_date, planId: dto.planId },
        update: { planId: dto.planId },
      });
    }
    return this.classPlan(dojoId, requesterId, dto.date, slotId);
  }

  private title(value: string) {
    const title = value.trim();
    if (title.length < 2) throw new BadRequestException('Ponle nombre al plan');
    return title;
  }

  private async findPlan(dojoId: string, planId: string) {
    const plan = await this.prisma.lessonPlan.findFirst({
      where: { id: planId, dojoId, archivedAt: null },
      select: { id: true },
    });
    if (!plan) throw new NotFoundException('El plan no existe');
    return plan;
  }
}
