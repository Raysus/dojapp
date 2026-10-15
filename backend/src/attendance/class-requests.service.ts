import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common'
import { DojoRole, Prisma } from '@prisma/client'
import { AuthorizationService } from '../authorization/authorization.service'
import { parseDay } from '../finance/finance.util'
import { PrismaService } from '../prisma/prisma.service'
import { nowInChile } from '../schedule/schedule.util'
import { CreateAbsenceNoticeDto, ReviewAbsenceNoticeDto } from './dto/class-request.dto'

function noticeDay(value: string) {
  const day = parseDay(value)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== value) throw new BadRequestException('La fecha no es válida')
  return day
}

const include = { student: { select: { name: true } }, createdBy: { select: { name: true } }, reviewedBy: { select: { name: true } } }

@Injectable()
export class ClassRequestsService {
  constructor(private readonly prisma: PrismaService, private readonly authz: AuthorizationService) {}

  private async assertFamily(dojoId: string, studentId: string, actorId: string) {
    await this.authz.assertStudentInDojo(studentId, dojoId)
    if (studentId === actorId) return
    const link = await this.prisma.guardianLink.findUnique({ where: { guardianId_studentId_dojoId: { guardianId: actorId, studentId, dojoId } } })
    if (!link) throw new ForbiddenException('No estás vinculado a este alumno en esta escuela')
  }

  async mine(dojoId: string, actorId: string, studentId = actorId) {
    await this.assertFamily(dojoId, studentId, actorId)
    return this.prisma.absenceNotice.findMany({ where: { dojoId, studentId }, include, orderBy: { date: 'desc' }, take: 60 })
  }

  async list(dojoId: string, actorId: string) {
    await this.authz.assertInstructorInDojo(actorId, dojoId)
    return this.prisma.absenceNotice.findMany({ where: { dojoId }, include, orderBy: [{ status: 'asc' }, { date: 'desc' }], take: 150 })
  }

  private async slot(dojoId: string, slotId: string, date: Date, tx: Prisma.TransactionClient = this.prisma) {
    const slot = await tx.classSlot.findFirst({ where: { id: slotId, dojoId, archivedAt: null } })
    if (!slot) throw new BadRequestException('La clase ya no está disponible')
    if (slot.weekday !== (date.getUTCDay() || 7)) throw new BadRequestException('La clase no corresponde al día elegido')
    return slot
  }

  async create(dojoId: string, actorId: string, dto: CreateAbsenceNoticeDto) {
    const studentId = dto.studentId ?? actorId
    await this.assertFamily(dojoId, studentId, actorId)
    const date = noticeDay(dto.date)
    const reason = dto.reason.trim()
    if (reason.length < 3) throw new BadRequestException('Explica el motivo de la ausencia')
    if (dto.slotId) {
      const slot = await this.slot(dojoId, dto.slotId, date)
      if (slot.rosterConfigured && !slot.studentIds.includes(studentId)) throw new BadRequestException('El alumno no está asignado a esa clase')
    }
    if (Boolean(dto.makeupDate) !== Boolean(dto.makeupSlotId)) throw new BadRequestException('Elige fecha y clase de recuperación')
    const makeupDate = dto.makeupDate ? noticeDay(dto.makeupDate) : null
    if (makeupDate) {
      if (makeupDate < date || dto.makeupDate! < nowInChile().date) throw new BadRequestException('La recuperación debe ser posterior a la ausencia y no puede estar en el pasado')
      if (dto.date === dto.makeupDate && (dto.slotId ?? '') === dto.makeupSlotId) throw new BadRequestException('Elige otra sesión para recuperar')
      await this.slot(dojoId, dto.makeupSlotId!, makeupDate)
    }
    try {
      return await this.prisma.absenceNotice.create({ data: {
        dojoId, studentId, createdById: actorId, date, slotId: dto.slotId ?? '', reason,
        makeupDate, makeupSlotId: dto.makeupSlotId || null, makeupStatus: makeupDate ? 'REQUESTED' : 'NONE',
      }, include })
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') {
        const restored = await this.prisma.absenceNotice.updateMany({ where: { dojoId, studentId, date, slotId: dto.slotId ?? '', status: 'CANCELLED' }, data: {
          reason, createdById: actorId, status: 'PENDING', reviewedById: null, reviewNote: null,
          makeupDate, makeupSlotId: dto.makeupSlotId || null, makeupStatus: makeupDate ? 'REQUESTED' : 'NONE',
        } })
        if (!restored.count) throw new ConflictException('Ya existe un aviso para ese alumno y sesión')
        return this.prisma.absenceNotice.findUnique({ where: { dojoId_studentId_date_slotId: { dojoId, studentId, date, slotId: dto.slotId ?? '' } }, include })
      }
      throw err
    }
  }

  async cancel(dojoId: string, id: string, actorId: string) {
    const notice = await this.prisma.absenceNotice.findFirst({ where: { id, dojoId } })
    if (!notice) throw new NotFoundException('El aviso no existe')
    await this.assertFamily(dojoId, notice.studentId, actorId)
    return this.prisma.absenceNotice.update({ where: { id }, data: { status: 'CANCELLED', makeupStatus: 'CANCELLED' }, include })
  }

  async review(dojoId: string, id: string, actorId: string, dto: ReviewAbsenceNoticeDto) {
    await this.authz.assertInstructorInDojo(actorId, dojoId)
    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "AbsenceNotice" WHERE "id" = ${id} AND "dojoId" = ${dojoId} FOR UPDATE`
      const notice = await tx.absenceNotice.findFirst({ where: { id, dojoId }, include })
      if (!notice) throw new NotFoundException('El aviso no existe')
      if (notice.status === 'CANCELLED') throw new BadRequestException('Este aviso fue cancelado por la familia')
      await this.authz.assertStudentInDojo(notice.studentId, dojoId)
      let makeupStatus: 'NONE' | 'CANCELLED' | 'CONFIRMED' | 'WAITLISTED' = notice.makeupDate ? 'CANCELLED' : 'NONE'
      if (dto.status === 'JUSTIFIED' && notice.makeupDate && notice.makeupSlotId) {
        if (notice.makeupDate.toISOString().slice(0, 10) < nowInChile().date) throw new BadRequestException('La fecha de recuperación ya pasó')
        await tx.$queryRaw`SELECT "id" FROM "ClassSlot" WHERE "id" = ${notice.makeupSlotId} AND "dojoId" = ${dojoId} FOR UPDATE`
        const slot = await this.slot(dojoId, notice.makeupSlotId, notice.makeupDate, tx)
        const members = await tx.dojoMembership.findMany({ where: { dojoId, role: DojoRole.STUDENT,
          ...(slot.rosterConfigured ? { userId: { in: slot.studentIds } } : {}),
        }, select: { userId: true } })
        const regulars = new Set(members.map(row => row.userId))
        const absent = await tx.absenceNotice.findMany({ where: { dojoId, date: notice.makeupDate, slotId: slot.id, status: 'JUSTIFIED' }, select: { studentId: true } })
        if (absent.some(row => row.studentId === notice.studentId)) throw new BadRequestException('El alumno tiene una ausencia justificada en la sesión de recuperación')
        const already = await tx.absenceNotice.findFirst({ where: { dojoId, studentId: notice.studentId,
          makeupDate: notice.makeupDate, makeupSlotId: slot.id, makeupStatus: 'CONFIRMED', id: { not: id },
        } })
        if (already) throw new ConflictException('El alumno ya tiene una recuperación confirmada en esa sesión')
        const extras = await tx.absenceNotice.count({ where: { dojoId, makeupDate: notice.makeupDate, makeupSlotId: slot.id,
          makeupStatus: 'CONFIRMED', id: { not: id }, studentId: { notIn: [...regulars] },
        } })
        makeupStatus = slot.capacity == null || regulars.has(notice.studentId) || regulars.size + extras < slot.capacity ? 'CONFIRMED' : 'WAITLISTED'
      }
      const updated = await tx.absenceNotice.update({ where: { id }, data: {
        status: dto.status, reviewedById: actorId, reviewNote: dto.note === undefined ? notice.reviewNote : dto.note?.trim() || null, makeupStatus,
      }, include })
      await tx.auditEvent.create({ data: { dojoId, actorId, entity: 'ABSENCE_NOTICE', entityId: id, action: 'ABSENCE_REVIEWED',
        summary: `${notice.student.name} · Ausencia ${notice.date.toISOString().slice(0, 10)}: ${dto.status === 'JUSTIFIED' ? 'justificada' : 'rechazada'}${notice.makeupDate ? ` · Recuperación: ${makeupStatus === 'CONFIRMED' ? 'confirmada' : makeupStatus === 'WAITLISTED' ? 'en espera' : 'cancelada'}` : ''}`.slice(0, 400),
      } })
      return updated
    })
  }
}
