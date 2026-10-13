import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { DojoRole, UserRole } from '@prisma/client'
import { AuthorizationService } from '../authorization/authorization.service'
import { emptyToNull } from '../events/events.util'
import { PrismaService } from '../prisma/prisma.service'
import { CreateClassSlotDto, UpdateClassSlotDto } from './dto/schedule.dto'
import { nextClass } from './schedule.util'

export type PublicClassSlot = {
  id: string
  dojoId: string
  weekday: number
  startTime: string
  endTime: string | null
  name: string
  studentIds: string[]
  rosterConfigured: boolean
}

type SlotRow = PublicClassSlot & { archivedAt: Date | null; createdAt: Date }

function toPublic(row: SlotRow, includeRoster = true): PublicClassSlot {
  return {
    id: row.id,
    dojoId: row.dojoId,
    weekday: row.weekday,
    startTime: row.startTime,
    endTime: row.endTime,
    name: row.name,
    studentIds: includeRoster ? row.studentIds : [],
    rosterConfigured: row.rosterConfigured,
  }
}

const ORDER = [{ weekday: 'asc' as const }, { startTime: 'asc' as const }]

@Injectable()
export class ScheduleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) {}

  async listForDojo(dojoId: string, userId: string) {
    await this.assertMember(userId, dojoId)
    const [rows, membership] = await Promise.all([
      this.activeSlots(dojoId),
      this.prisma.dojoMembership.findFirst({ where: { dojoId, userId }, select: { role: true } }),
    ])
    const mayReadRoster = membership?.role === DojoRole.PROFESSOR || membership?.role === DojoRole.INSTRUCTOR
    return rows.map(row => toPublic(row, mayReadRoster))
  }

  /** Active weekly slots of a dojo, without permission checks (for internal use). */
  activeSlots(dojoId: string) {
    return this.prisma.classSlot.findMany({
      where: { dojoId, archivedAt: null },
      orderBy: ORDER,
    })
  }

  async listMine(userId: string) {
    const memberships = await this.prisma.dojoMembership.findMany({
      where: { userId, role: DojoRole.STUDENT },
      select: { dojo: { select: { id: true, name: true } } },
    })
    if (!memberships.length) return []

    const rows = await this.prisma.classSlot.findMany({
      where: { dojoId: { in: memberships.map(m => m.dojo.id) }, archivedAt: null },
      orderBy: ORDER,
    })

    return memberships
      .map(({ dojo }) => {
        const slots = rows.filter(r => r.dojoId === dojo.id).map(row => toPublic(row, false))
        const next = nextClass(slots)
        return {
          dojoId: dojo.id,
          dojoName: dojo.name,
          slots,
          next: next ? { slotId: next.slot.id, date: next.date } : null,
        }
      })
      .filter(block => block.slots.length > 0)
  }

  async create(dojoId: string, userId: string, dto: CreateClassSlotDto) {
    await this.assertStaff(userId, dojoId)
    const name = dto.name.trim()
    if (!name) throw new BadRequestException('Ponle nombre a la clase')
    this.assertTimes(dto.startTime, dto.endTime)

    const row = await this.prisma.classSlot.create({
      data: {
        dojoId,
        weekday: dto.weekday,
        startTime: dto.startTime,
        endTime: emptyToNull(dto.endTime),
        name,
      },
    })
    return toPublic(row)
  }

  async update(dojoId: string, slotId: string, userId: string, dto: UpdateClassSlotDto) {
    await this.assertStaff(userId, dojoId)
    const existing = await this.prisma.classSlot.findFirst({
      where: { id: slotId, dojoId, archivedAt: null },
    })
    if (!existing) throw new NotFoundException('La clase no existe')

    const data: Partial<Pick<SlotRow, 'weekday' | 'startTime' | 'endTime' | 'name' | 'studentIds' | 'rosterConfigured'>> = {}
    if (dto.weekday != null) data.weekday = dto.weekday
    if (dto.startTime != null) data.startTime = dto.startTime
    if (dto.endTime !== undefined) data.endTime = emptyToNull(dto.endTime)
    if (dto.name != null) {
      const name = dto.name.trim()
      if (!name) throw new BadRequestException('Ponle nombre a la clase')
      data.name = name
    }
    if (dto.studentIds !== undefined) {
      const studentIds = [...new Set(dto.studentIds)]
      const count = await this.prisma.dojoMembership.count({
        where: { dojoId, role: DojoRole.STUDENT, userId: { in: studentIds } },
      })
      if (count !== studentIds.length) {
        throw new BadRequestException('La lista contiene personas que no son alumnos de esta escuela')
      }
      data.studentIds = studentIds
      data.rosterConfigured = true
    }
    this.assertTimes(data.startTime ?? existing.startTime, data.endTime !== undefined ? data.endTime : existing.endTime)

    const row = await this.prisma.classSlot.update({ where: { id: slotId }, data })
    return toPublic(row)
  }

  /** Archive instead of delete: past attendance keeps pointing at the class. */
  async archive(dojoId: string, slotId: string, userId: string) {
    await this.assertStaff(userId, dojoId)
    const existing = await this.prisma.classSlot.findFirst({
      where: { id: slotId, dojoId, archivedAt: null },
      select: { id: true },
    })
    if (!existing) throw new NotFoundException('La clase no existe')
    await this.prisma.classSlot.update({
      where: { id: slotId },
      data: { archivedAt: new Date() },
    })
    return { ok: true }
  }

  private assertTimes(start: string, end?: string | null) {
    if (end && end <= start) {
      throw new BadRequestException('La hora de término debe ser posterior al inicio')
    }
  }

  private async assertStaff(userId: string, dojoId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    })
    if (user?.role === UserRole.ADMIN) return
    await this.authz.assertDojoRole(userId, dojoId, [DojoRole.PROFESSOR, DojoRole.INSTRUCTOR])
  }

  private async assertMember(userId: string, dojoId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    })
    if (user?.role === UserRole.ADMIN) return
    await this.authz.assertUserInDojo(userId, dojoId)
  }
}
