import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { cleanPreference, preferenceKinds } from './workflow.rules';
import { AuthorizationService } from '../authorization/authorization.service';
import { isMinor } from '../authorization/student-access';
@Injectable()
export class WorkflowService {
  constructor(
    private readonly db: PrismaService,
    private readonly authz: AuthorizationService,
  ) {}
  private key(scope: string, kind: string) {
    if (
      !/^[a-zA-Z0-9-]{1,80}$/.test(scope) ||
      !preferenceKinds.includes(kind as (typeof preferenceKinds)[number])
    )
      throw new BadRequestException('Configuración no válida.');
  }
  async read(userId: string, scope: string, kind: string) {
    this.key(scope, kind);
    const row = await this.db.workflowPreference.findUnique({
      where: { userId_scope_kind: { userId, scope, kind } },
    });
    return { payload: row?.payload ?? null, version: row?.version ?? null };
  }
  async save(
    userId: string,
    scope: string,
    kind: string,
    payload: unknown,
    expectedVersion: string | null,
  ) {
    this.key(scope, kind);
    const cleaned = cleanPreference(kind, payload);
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${userId} FOR UPDATE`;
      const old = await tx.workflowPreference.findUnique({
        where: { userId_scope_kind: { userId, scope, kind } },
      });
      if ((old?.version ?? null) !== (expectedVersion ?? null))
        throw new ConflictException(
          'La configuración cambió en otro dispositivo. Actualiza antes de guardar.',
        );
      const data = { payload: cleaned, version: randomUUID() };
      const row = old
        ? await tx.workflowPreference.update({ where: { id: old.id }, data })
        : await tx.workflowPreference.create({
            data: { userId, scope, kind, ...data },
          });
      return { payload: row.payload, version: row.version };
    });
  }
  async search(userId: string, query: string) {
    const q = query?.trim();
    if (!q || q.length < 2 || q.length > 80)
      throw new BadRequestException('Escribe entre dos y ochenta caracteres.');
    const [members, user, links] = await Promise.all([
      this.db.dojoMembership.findMany({
        where: { userId },
        select: { dojoId: true, role: true, dojo: { select: { name: true } } },
      }),
      this.db.user.findUniqueOrThrow({
        where: { id: userId },
        select: { birthDate: true, accessMode: true },
      }),
      this.db.guardianLink.findMany({
        where: {
          guardianId: userId,
          student: {
            dojoMemberships: { some: { role: 'STUDENT', dojoId: { not: '' } } },
          },
        },
        select: {
          dojoId: true,
          studentId: true,
          paymentResponsible: true,
          dojo: { select: { name: true } },
          student: { select: { name: true } },
        },
      }),
    ]);
    const staff = members.filter((m) =>
        ['PROFESSOR', 'INSTRUCTOR'].includes(m.role),
      ),
      staffIds = staff.map((m) => m.dojoId),
      financeIds = members
        .filter((m) => m.role === 'PROFESSOR')
        .map((m) => m.dojoId);
    const linkedMembers = links.length
      ? await this.db.dojoMembership.findMany({
          where: {
            role: 'STUDENT',
            OR: links.map((l) => ({ dojoId: l.dojoId, userId: l.studentId })),
          },
          select: { dojoId: true, userId: true },
        })
      : [];
    const family =
      user.birthDate &&
      !isMinor(user.birthDate) &&
      user.accessMode === 'INDEPENDENT'
        ? links.filter((l) =>
            linkedMembers.some(
              (m) => m.dojoId === l.dojoId && m.userId === l.studentId,
            ),
          )
        : [];
    const students = members.filter((m) => m.role === 'STUDENT');
    let ownPairs = [
      ...students.map((m) => ({ dojoId: m.dojoId, studentId: userId })),
      ...family.map((l) => ({ dojoId: l.dojoId, studentId: l.studentId })),
    ];
    let ownSchoolIds = [...new Set(ownPairs.map((p) => p.dojoId))];
    let currentFamily = family.filter((l) =>
      ownPairs.some(
        (p) => p.dojoId === l.dojoId && p.studentId === l.studentId,
      ),
    );
    const schoolName = (id: string) =>
      members.find((m) => m.dojoId === id)?.dojo.name ??
      currentFamily.find((l) => l.dojoId === id)?.dojo.name ??
      'Escuela';
    const [people, guardians, payments, events] = await Promise.all([
      staffIds.length
        ? this.db.dojoMembership.findMany({
            where: {
              dojoId: { in: staffIds },
              role: 'STUDENT',
              user: {
                OR: [
                  { name: { contains: q, mode: 'insensitive' } },
                  { email: { contains: q, mode: 'insensitive' } },
                  { rut: { contains: q, mode: 'insensitive' } },
                ],
              },
            },
            select: {
              dojoId: true,
              user: { select: { id: true, name: true } },
            },
            take: 12,
          })
        : [],
      staffIds.length
        ? this.db.guardianLink.findMany({
            where: {
              dojoId: { in: staffIds },
              student: { dojoMemberships: { some: { role: 'STUDENT' } } },
              guardian: {
                OR: [
                  { name: { contains: q, mode: 'insensitive' } },
                  { email: { contains: q, mode: 'insensitive' } },
                ],
              },
            },
            select: {
              dojoId: true,
              studentId: true,
              guardian: { select: { id: true, name: true } },
            },
            take: 8,
          })
        : [],
      this.db.ledgerEntry.findMany({
        where: {
          kind: 'INCOME',
          OR: [
            ...(financeIds.length ? [{ dojoId: { in: financeIds } }] : []),
            ...ownPairs
              .filter(
                (p) =>
                  p.studentId === userId ||
                  currentFamily.some(
                    (l) =>
                      l.dojoId === p.dojoId &&
                      l.studentId === p.studentId &&
                      l.paymentResponsible,
                  ),
              )
              .map((p) => ({ dojoId: p.dojoId, studentId: p.studentId })),
          ],
          title: { contains: q, mode: 'insensitive' },
        },
        select: { id: true, dojoId: true, title: true, studentId: true },
        take: 10,
      }),
      this.db.dojoEvent.findMany({
        where: {
          dojoId: { in: [...new Set([...staffIds, ...ownSchoolIds])] },
          title: { contains: q, mode: 'insensitive' },
        },
        select: { id: true, dojoId: true, title: true },
        take: 10,
      }),
    ]);
    // Revalidate teaching access before releasing school-wide search results.
    const allowed = new Set<string>(),
      allowedFinance = new Set<string>();
    for (const id of staffIds) {
      try {
        const current = await this.authz.assertInstructorInDojo(userId, id);
        if (current.role === 'PROFESSOR') allowedFinance.add(id);
        allowed.add(id);
      } catch {
        continue;
      }
    }
    const freshMembers = await this.db.dojoMembership.findMany({
      where: {
        OR: ownPairs.map((p) => ({ dojoId: p.dojoId, userId: p.studentId })),
        role: 'STUDENT',
      },
      select: { dojoId: true, userId: true },
    });
    const freshLinks = family.length
      ? await this.db.guardianLink.findMany({
          where: {
            guardianId: userId,
            OR: family.map((l) => ({
              dojoId: l.dojoId,
              studentId: l.studentId,
            })),
          },
          select: { dojoId: true, studentId: true, paymentResponsible: true },
        })
      : [];
    const freshUser = await this.db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { birthDate: true, accessMode: true },
    });
    currentFamily = currentFamily.filter(
      (l) =>
        freshUser.birthDate &&
        !isMinor(freshUser.birthDate) &&
        freshUser.accessMode === 'INDEPENDENT' &&
        freshLinks.some(
          (f) => f.dojoId === l.dojoId && f.studentId === l.studentId,
        ) &&
        freshMembers.some(
          (m) => m.dojoId === l.dojoId && m.userId === l.studentId,
        ),
    );
    currentFamily = currentFamily.map((l) => ({
      ...l,
      paymentResponsible: !!freshLinks.find(
        (f) => f.dojoId === l.dojoId && f.studentId === l.studentId,
      )?.paymentResponsible,
    }));
    ownPairs = ownPairs.filter(
      (p) =>
        freshMembers.some(
          (m) => m.dojoId === p.dojoId && m.userId === p.studentId,
        ) &&
        (p.studentId === userId ||
          currentFamily.some(
            (l) => l.dojoId === p.dojoId && l.studentId === p.studentId,
          )),
    );
    ownSchoolIds = [...new Set(ownPairs.map((p) => p.dojoId))];
    const results: {
      id: string;
      label: string;
      type: string;
      school: string;
      to: string;
    }[] = [];
    for (const p of people)
      if (allowed.has(p.dojoId))
        results.push({
          id: 's' + p.dojoId + p.user.id,
          label: p.user.name ?? 'Alumno',
          type: 'Alumno',
          school: schoolName(p.dojoId),
          to: `/dojos/${p.dojoId}/students/${p.user.id}`,
        });
    const guardianMembers = guardians.length
      ? await this.db.dojoMembership.findMany({
          where: {
            role: 'STUDENT',
            OR: guardians.map((p) => ({
              dojoId: p.dojoId,
              userId: p.studentId,
            })),
          },
          select: { dojoId: true, userId: true },
        })
      : [];
    for (const p of guardians)
      if (
        allowed.has(p.dojoId) &&
        guardianMembers.some(
          (m) => m.dojoId === p.dojoId && m.userId === p.studentId,
        )
      )
        results.push({
          id: 'g' + p.dojoId + p.guardian.id,
          label: p.guardian.name ?? 'Apoderado',
          type: 'Apoderado',
          school: schoolName(p.dojoId),
          to: `/dojos/${p.dojoId}/students/${p.studentId}`,
        });
    for (const p of payments)
      if (
        allowedFinance.has(p.dojoId) ||
        ownPairs.some(
          (o) =>
            o.dojoId === p.dojoId &&
            o.studentId === p.studentId &&
            (o.studentId === userId ||
              currentFamily.some(
                (l) =>
                  l.dojoId === o.dojoId &&
                  l.studentId === o.studentId &&
                  l.paymentResponsible,
              )),
        )
      )
        results.push({
          id: 'p' + p.id,
          label: p.title,
          type: 'Cobro',
          school: schoolName(p.dojoId),
          to: allowedFinance.has(p.dojoId)
            ? `/dojos/${p.dojoId}/finance`
            : students.some((m) => m.dojoId === p.dojoId)
              ? '/student/gestiones'
              : `/familia?ver=pagos&dojo=${p.dojoId}&hijo=${p.studentId ?? ''}`,
        });
    for (const e of events)
      if (allowed.has(e.dojoId) || ownSchoolIds.includes(e.dojoId))
        results.push({
          id: 'e' + e.id,
          label: e.title,
          type: 'Actividad',
          school: schoolName(e.dojoId),
          to: allowed.has(e.dojoId)
            ? `/professor/dojos/${e.dojoId}/eventos`
            : students.some((m) => m.dojoId === e.dojoId)
              ? '/student/clases'
              : '/familia?ver=agenda',
        });
    for (const l of currentFamily)
      if (l.student.name?.toLocaleLowerCase().includes(q.toLocaleLowerCase()))
        results.push({
          id: 'f' + l.dojoId + l.studentId,
          label: l.student.name,
          type: 'Mi familia',
          school: schoolName(l.dojoId),
          to: `/familia?dojo=${l.dojoId}&hijo=${l.studentId}`,
        });
    return {
      results: [...new Map(results.map((r) => [r.id, r])).values()].slice(
        0,
        40,
      ),
    };
  }
}
