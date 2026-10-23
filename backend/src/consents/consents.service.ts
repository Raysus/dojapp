import { MailService } from '../mail/mail.service';
import { appPublicUrl, enrollmentReviewedEmail } from '../mail/mail.templates';
import { isDemoEmail } from '../demo/demo.catalog';
import {
  guardianManaged,
  isManagedEmail,
} from '../authorization/student-access';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { DojoRole } from '@prisma/client';
import { AuthorizationService } from '../authorization/authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  CONSENT_SOURCE,
  CONSENT_VERSIONS,
  REQUIRED_CONSENTS,
  consentText,
} from './consents.catalog';
import {
  currentForUser,
  needsAnswer,
  summarizeConsents,
} from './consents.util';
import {
  ConsentDecisionDto,
  RecordStudentConsentsDto,
  SaveMyConsentsDto,
} from './dto/consent.dto';

function uniqueByKind(decisions: ConsentDecisionDto[]) {
  const byKind = new Map<string, ConsentDecisionDto>();
  for (const d of decisions) byKind.set(d.kind, d);
  return [...byKind.values()];
}

function signer(dto: { signerName?: string; signerIsGuardian?: boolean }) {
  const signerName = dto.signerName?.trim() || null;
  const signerIsGuardian = !!dto.signerIsGuardian;
  if (signerIsGuardian && !signerName) {
    throw new BadRequestException('Indica el nombre del tutor/a que autoriza');
  }
  return { signerName, signerIsGuardian };
}

@Injectable()
export class ConsentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
    private readonly mail: MailService,
  ) {}

  async listMine(userId: string) {
    const memberships = await this.prisma.dojoMembership.findMany({
      where: { userId, role: DojoRole.STUDENT },
      select: { dojo: { select: { id: true, name: true } } },
      orderBy: { dojo: { name: 'asc' } },
    });
    if (!memberships.length) return [];

    await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { birthDate: true, accessMode: true },
    });
    const records = await this.prisma.consentRecord.findMany({
      where: { userId, dojoId: { in: memberships.map((m) => m.dojo.id) } },
      orderBy: { createdAt: 'desc' },
    });

    return memberships.map(({ dojo }) => {
      const consents = currentForUser(
        userId,
        records.filter((r) => r.dojoId === dojo.id),
      );
      return {
        dojoId: dojo.id,
        dojoName: dojo.name,
        consents,
        pendingCount: consents.filter((c) => needsAnswer(c.state)).length,
        participation: REQUIRED_CONSENTS.every(
          (kind) => consents.find((c) => c.kind === kind)?.state === 'GRANTED',
        )
          ? 'ACTIVE'
          : consents.some(
                (c) =>
                  REQUIRED_CONSENTS.includes(c.kind) && c.state === 'DENIED',
              )
            ? 'SUSPENDED'
            : 'PENDING_CONSENTS',
      };
    });
  }

  async saveMine(userId: string, dto: SaveMyConsentsDto) {
    await this.authz.assertStudentInDojo(userId, dto.dojoId);
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { name: true, birthDate: true, accessMode: true },
    });
    if (guardianManaged(user))
      throw new ForbiddenException(
        'El apoderado debe responder desde Mi familia',
      );
    const who = { signerName: user.name, signerIsGuardian: false };

    await this.write(
      userId,
      dto.dojoId,
      userId,
      dto.decisions,
      CONSENT_SOURCE.SELF,
      who,
    );

    const blocks = await this.listMine(userId);
    return blocks.find((b) => b.dojoId === dto.dojoId) ?? null;
  }

  private async write(
    userId: string,
    dojoId: string,
    actorId: string,
    decisions: ConsentDecisionDto[],
    source: string,
    who: { signerName: string | null; signerIsGuardian: boolean },
    note?: string | null,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "DojoMembership" WHERE "dojoId" = ${dojoId} AND "userId" = ${userId} FOR UPDATE`;
      const latest = await tx.consentRecord.findFirst({
        where: { userId, dojoId },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      });
      const decidedAt = new Date(
        Math.max(Date.now(), (latest?.createdAt.getTime() ?? 0) + 1),
      );
      const data = uniqueByKind(decisions).map((d) => ({
        userId,
        dojoId,
        kind: d.kind,
        granted: d.granted,
        version: CONSENT_VERSIONS[d.kind],
        source,
        recordedById: actorId,
        ...who,
        note,
        textSnapshot: consentText(d.kind),
        createdAt: decidedAt,
      }));
      await tx.consentRecord.createMany({ data });
      await tx.auditEvent.create({
        data: {
          dojoId,
          actorId,
          entity: 'CONSENT',
          entityId: userId,
          action: 'CONSENTS_RECORDED',
          summary: `Autorizaciones: ${data.map((d) => `${d.kind}: ${d.granted ? 'acepta' : 'no acepta'}`).join(' · ')}`,
        },
      });
    });
    if (
      decisions.some((d) => REQUIRED_CONSENTS.includes(d.kind) && !d.granted)
    ) {
      const staff = await this.prisma.dojoMembership.findMany({
        where: { dojoId, role: DojoRole.PROFESSOR },
        select: {
          dojo: { select: { name: true } },
          user: { select: { email: true } },
        },
      });
      for (const member of staff)
        if (!isDemoEmail(member.user.email)) {
          await this.mail.send(
            enrollmentReviewedEmail({
              to: member.user.email,
              schoolName: member.dojo.name,
              text: 'Se retiró una autorización obligatoria. La participación del alumno está suspendida. Revisa la ficha y coordina con su responsable.',
              link: `${appPublicUrl()}/dojos/${dojoId}/students/${userId}`,
            }),
          );
        }
    }
  }

  /** Caller must have checked the guardian link for this student and dojo. */
  async saveAsGuardian(
    studentId: string,
    guardian: { id: string; name: string },
    dojoId: string,
    decisions: ConsentDecisionDto[],
  ) {
    await this.authz.assertStudentInDojo(studentId, dojoId);
    await this.write(
      studentId,
      dojoId,
      guardian.id,
      decisions,
      CONSENT_SOURCE.GUARDIAN,
      { signerName: guardian.name, signerIsGuardian: true },
    );
    const blocks = await this.listMine(studentId);
    return blocks.find((b) => b.dojoId === dojoId) ?? null;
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
    ]);

    const students = memberships.map((m) => ({
      userId: m.user.id,
      name: m.user.name,
      email: isManagedEmail(m.user.email) ? '' : m.user.email,
    }));
    const names = new Map(students.map((s) => [s.userId, s.name]));
    const current = records.filter((r) => names.has(r.userId));

    return {
      ...summarizeConsents(students, current),
      recent: current.slice(0, 12).map((r) => ({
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
    };
  }

  async studentHistory(dojoId: string, studentId: string) {
    const membership = await this.authz.assertStudentInDojo(studentId, dojoId);

    const records = await this.prisma.consentRecord.findMany({
      where: { userId: studentId, dojoId },
      orderBy: { createdAt: 'desc' },
      take: 300,
    });

    const recorderIds = [...new Set(records.map((r) => r.recordedById))];
    const recorders = recorderIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: recorderIds } },
          select: { id: true, name: true },
        })
      : [];
    const recorderName = new Map(recorders.map((u) => [u.id, u.name]));

    return {
      student: {
        id: membership.user.id,
        name: membership.user.name,
        email: isManagedEmail(membership.user.email)
          ? ''
          : membership.user.email,
      },
      current: currentForUser(studentId, records),
      history: records.map((r) => ({
        id: r.id,
        kind: r.kind,
        granted: r.granted,
        version: r.version,
        source: r.source,
        signerName: r.signerName,
        signerIsGuardian: r.signerIsGuardian,
        note: r.note,
        textSnapshot: r.textSnapshot,
        recordedBy: recorderName.get(r.recordedById) ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  async recordForStudent(
    dojoId: string,
    staffId: string,
    studentId: string,
    dto: RecordStudentConsentsDto,
  ) {
    await this.authz.assertStudentInDojo(studentId, dojoId);
    const who = signer(dto);
    const note = dto.note?.trim() || null;

    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: studentId },
      select: { birthDate: true, accessMode: true },
    });
    if (guardianManaged(user)) {
      if (!who.signerIsGuardian || !who.signerName)
        throw new BadRequestException(
          'Registra el nombre del apoderado que entregó la autorización',
        );
      const links = await this.prisma.guardianLink.findMany({
        where: { studentId, dojoId },
        select: { guardian: { select: { name: true } } },
      });
      if (
        !links.some(
          (link) =>
            link.guardian.name.trim().toLocaleLowerCase('es') ===
            who.signerName!.toLocaleLowerCase('es'),
        )
      )
        throw new BadRequestException(
          'El firmante debe estar vinculado como apoderado del alumno',
        );
    }
    await this.write(
      studentId,
      dojoId,
      staffId,
      dto.decisions,
      CONSENT_SOURCE.STAFF,
      who,
      note,
    );

    return this.studentHistory(dojoId, studentId);
  }
}
