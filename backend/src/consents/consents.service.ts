import { BadRequestException, Injectable } from '@nestjs/common'
import { DojoRole } from '@prisma/client'
import { AuthorizationService } from '../authorization/authorization.service'
import { PrismaService } from '../prisma/prisma.service'
import { CONSENT_SOURCE, CONSENT_VERSIONS } from './consents.catalog'
import { currentForUser, needsAnswer, summarizeConsents } from './consents.util'
import {
  ConsentDecisionDto,
  RecordStudentConsentsDto,
  SaveMyConsentsDto,
} from './dto/consent.dto'

function uniqueByKind(decisions: ConsentDecisionDto[]) {
  const byKind = new Map<string, ConsentDecisionDto>()
  for (const d of decisions) byKind.set(d.kind, d)
  return [...byKind.values()]
}

function signer(dto: { signerName?: string; signerIsGuardian?: boolean }) {
  const signerName = dto.signerName?.trim() || null
  const signerIsGuardian = !!dto.signerIsGuardian
  if (signerIsGuardian && !signerName) {
    throw new BadRequestException('Indica el nombre del tutor/a que autoriza')
  }
  return { signerName, signerIsGuardian }
}

@Injectable()
export class ConsentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) {}

  async listMine(userId: string) {
    const memberships = await this.prisma.dojoMembership.findMany({
      where: { userId, role: DojoRole.STUDENT },
      select: { dojo: { select: { id: true, name: true } } },
      orderBy: { dojo: { name: 'asc' } },
    })
    if (!memberships.length) return []

    const records = await this.prisma.consentRecord.findMany({
      where: { userId, dojoId: { in: memberships.map(m => m.dojo.id) } },
      orderBy: { createdAt: 'desc' },
    })

    return memberships.map(({ dojo }) => {
      const consents = currentForUser(
        userId,
        records.filter(r => r.dojoId === dojo.id),
      )
      return {
        dojoId: dojo.id,
        dojoName: dojo.name,
        consents,
        pendingCount: consents.filter(c => needsAnswer(c.state)).length,
      }
    })
  }

  async saveMine(userId: string, dto: SaveMyConsentsDto) {
    await this.authz.assertStudentInDojo(userId, dto.dojoId)
    const who = signer(dto)

    await this.prisma.consentRecord.createMany({
      data: uniqueByKind(dto.decisions).map(d => ({
        userId,
        dojoId: dto.dojoId,
        kind: d.kind,
        granted: d.granted,
        version: CONSENT_VERSIONS[d.kind],
        source: CONSENT_SOURCE.SELF,
        recordedById: userId,
        ...who,
      })),
    })

    const blocks = await this.listMine(userId)
    return blocks.find(b => b.dojoId === dto.dojoId) ?? null
  }

  /** Caller must have checked the guardian link for this student and dojo. */
  async saveAsGuardian(
    studentId: string,
    guardian: { id: string; name: string },
    dojoId: string,
    decisions: ConsentDecisionDto[],
  ) {
    await this.authz.assertStudentInDojo(studentId, dojoId)
    await this.prisma.consentRecord.createMany({
      data: uniqueByKind(decisions).map(d => ({
        userId: studentId,
        dojoId,
        kind: d.kind,
        granted: d.granted,
        version: CONSENT_VERSIONS[d.kind],
        source: CONSENT_SOURCE.GUARDIAN,
        recordedById: guardian.id,
        signerName: guardian.name,
        signerIsGuardian: true,
      })),
    })
    const blocks = await this.listMine(studentId)
    return blocks.find(b => b.dojoId === dojoId) ?? null
  }

  async dojoOverview(dojoId: string) {
    const [memberships, records] = await Promise.all([
      this.prisma.dojoMembership.findMany({
        where: { dojoId, role: DojoRole.STUDENT },
        select: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { user: { name: 'asc' } },
      }),
      this.prisma.consentRecord.findMany({
        where: { dojoId },
        orderBy: { createdAt: 'desc' },
      }),
    ])

    const students = memberships.map(m => ({
      userId: m.user.id,
      name: m.user.name,
      email: m.user.email,
    }))
    const names = new Map(students.map(s => [s.userId, s.name]))
    const current = records.filter(r => names.has(r.userId))

    return {
      ...summarizeConsents(students, current),
      recent: current.slice(0, 12).map(r => ({
        id: r.id,
        userId: r.userId,
        name: names.get(r.userId) ?? '',
        kind: r.kind,
        granted: r.granted,
        source: r.source,
        signerName: r.signerName,
        signerIsGuardian: r.signerIsGuardian,
        createdAt: r.createdAt.toISOString(),
      })),
    }
  }

  async studentHistory(dojoId: string, studentId: string) {
    const membership = await this.authz.assertStudentInDojo(studentId, dojoId)

    const records = await this.prisma.consentRecord.findMany({
      where: { userId: studentId, dojoId },
      orderBy: { createdAt: 'desc' },
      take: 300,
    })

    const recorderIds = [...new Set(records.map(r => r.recordedById))]
    const recorders = recorderIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: recorderIds } },
          select: { id: true, name: true },
        })
      : []
    const recorderName = new Map(recorders.map(u => [u.id, u.name]))

    return {
      student: {
        id: membership.user.id,
        name: membership.user.name,
        email: membership.user.email,
      },
      current: currentForUser(studentId, records),
      history: records.map(r => ({
        id: r.id,
        kind: r.kind,
        granted: r.granted,
        version: r.version,
        source: r.source,
        signerName: r.signerName,
        signerIsGuardian: r.signerIsGuardian,
        note: r.note,
        recordedBy: recorderName.get(r.recordedById) ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
    }
  }

  async recordForStudent(
    dojoId: string,
    staffId: string,
    studentId: string,
    dto: RecordStudentConsentsDto,
  ) {
    await this.authz.assertStudentInDojo(studentId, dojoId)
    const who = signer(dto)
    const note = dto.note?.trim() || null

    await this.prisma.consentRecord.createMany({
      data: uniqueByKind(dto.decisions).map(d => ({
        userId: studentId,
        dojoId,
        kind: d.kind,
        granted: d.granted,
        version: CONSENT_VERSIONS[d.kind],
        source: CONSENT_SOURCE.STAFF,
        recordedById: staffId,
        note,
        ...who,
      })),
    })

    return this.studentHistory(dojoId, studentId)
  }
}
