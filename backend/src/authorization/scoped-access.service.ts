import {
  BadRequestException,
  ForbiddenException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { assertFunctionAccount } from '../school-functions/function-access';
import { isDemoEmail } from '../demo/demo.catalog';

export const pendingAccessGrantWhere =
  (): Prisma.ScopedAccessGrantWhereInput => ({
    approvalStatus: 'PENDING',
    revokedAt: null,
    OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
  });

const reservedAccount = (email?: string) =>
  isDemoEmail(email) ||
  /^demo\.[a-z0-9._-]+@dojirapp\.cl$/i.test(email || '') ||
  ['alumno@dojo.cl', 'sensei@dojo.cl', 'admin@dojo.cl'].includes(
    (email || '').toLowerCase(),
  );

export const SCOPED_PERMISSIONS = [
  {
    id: 'dojo.directory.read',
    label: 'Ver directorio básico de dojos',
    group: 'Directorio',
    requires: [],
    sensitive: false,
  },
  {
    id: 'exam.board.read',
    label: 'Ver mesa académica de exámenes',
    group: 'Exámenes',
    requires: ['dojo.directory.read'],
    sensitive: false,
  },
  {
    id: 'exam.result.write',
    label: 'Evaluar convocatorias existentes',
    group: 'Exámenes',
    requires: ['dojo.directory.read', 'exam.board.read'],
    sensitive: true,
  },
  {
    id: 'finance.read',
    label: 'Consultar movimientos de caja y deudas',
    group: 'Finanzas',
    requires: ['dojo.directory.read'],
    sensitive: true,
  },
  {
    id: 'users.read',
    label: 'Consultar integrantes y correos de la escuela',
    group: 'Usuarios',
    requires: ['dojo.directory.read'],
    sensitive: true,
  },
  {
    id: 'documents.read',
    label: 'Consultar archivo documental',
    group: 'Documentos',
    requires: ['dojo.directory.read'],
    sensitive: true,
  },
  {
    id: 'documents.download',
    label: 'Descargar documentos',
    group: 'Documentos',
    requires: ['dojo.directory.read', 'documents.read'],
    sensitive: true,
  },
  {
    id: 'documents.review',
    label: 'Revisar documentos',
    group: 'Documentos',
    requires: ['dojo.directory.read', 'documents.read'],
    sensitive: true,
  },
  {
    id: 'team.read',
    label: 'Consultar equipo docente',
    group: 'Equipo',
    requires: ['dojo.directory.read'],
    sensitive: true,
  },
  {
    id: 'team.write',
    label: 'Agregar o retirar instructores existentes',
    group: 'Equipo',
    requires: ['dojo.directory.read', 'team.read'],
    sensitive: true,
  },
  {
    id: 'enrollments.read',
    label: 'Consultar solicitudes de inscripción verificadas',
    group: 'Inscripciones',
    requires: ['dojo.directory.read'],
    sensitive: true,
  },
  {
    id: 'enrollments.stage.write',
    label: 'Actualizar el seguimiento de inscripciones',
    group: 'Inscripciones',
    requires: ['dojo.directory.read', 'enrollments.read'],
    sensitive: true,
  },
] as const;
export type AcademicPermission = (typeof SCOPED_PERMISSIONS)[number]['id'];
const ACADEMIC = [
  'dojo.directory.read',
  'exam.board.read',
  'exam.result.write',
];
export const SCOPED_PROFILES = {
  DIRECTOR: { name: 'Director de organización', permissions: ACADEMIC },
  EXAMINER: { name: 'Examinador invitado', permissions: ACADEMIC },
  OBSERVER: {
    name: 'Observador académico',
    permissions: ['dojo.directory.read', 'exam.board.read'],
  },
  FINANCE: {
    name: 'Consulta financiera',
    permissions: ['dojo.directory.read', 'finance.read'],
  },
  DOCUMENTS: {
    name: 'Revisor documental',
    permissions: [
      'dojo.directory.read',
      'documents.read',
      'documents.download',
      'documents.review',
    ],
  },
  TEAM: {
    name: 'Coordinación de equipo',
    permissions: [
      'dojo.directory.read',
      'users.read',
      'team.read',
      'team.write',
    ],
  },
  ENROLLMENTS: {
    name: 'Revisión de inscripciones',
    permissions: [
      'dojo.directory.read',
      'enrollments.read',
      'enrollments.stage.write',
    ],
  },
  CUSTOM: { name: 'Personalizado', permissions: [] },
};

@Injectable()
export class ScopedAccessService {
  constructor(private readonly prisma: PrismaService) {}
  catalog() {
    return {
      permissions: SCOPED_PERMISSIONS,
      profiles: SCOPED_PROFILES,
      excludes: [
        'Ficha médica',
        'Credenciales y cuentas de pago',
        'Cambio de rol global',
        'Configuración del dojo',
        'Acceso al mantenedor',
      ],
    };
  }
  active(userId: string): Prisma.ScopedAccessGrantWhereInput {
    return {
      userId,
      revokedAt: null,
      approvalStatus: 'APPROVED',
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    };
  }
  async assertAcademic(
    userId: string,
    dojoId: string,
    permission: AcademicPermission,
    transaction?: Prisma.TransactionClient,
    examCallId?: string,
  ) {
    const db = transaction ?? this.prisma;
    if (transaction) {
      await db.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${userId} FOR SHARE`;
      await db.$queryRaw`SELECT "id" FROM "DojoMembership" WHERE "userId"=${userId} AND "dojoId"=${dojoId} FOR SHARE`;
    }
    const [user, dojo] = await Promise.all([
      db.user.findUnique({
        where: { id: userId },
        select: { role: true, accessMode: true, email: true },
      }),
      db.dojo.findUnique({
        where: { id: dojoId },
        select: { organizationId: true },
      }),
    ]);
    if (
      !user ||
      user.accessMode === 'MANAGED' ||
      reservedAccount(user.email) ||
      !dojo
    )
      throw new ForbiddenException('Sin acceso a este ámbito');
    if (user.role === UserRole.ADMIN) return;
    const membership = await db.dojoMembership.findUnique({
      where: { userId_dojoId: { userId, dojoId } },
      select: { role: true },
    });
    if (
      membership &&
      (membership.role === 'PROFESSOR' ||
        (membership.role === 'INSTRUCTOR' && ACADEMIC.includes(permission)))
    )
      return;
    await assertFunctionAccount(db, userId);
    // The school organization is resolved from the database, never from request parameters.
    const grants = await db.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "ScopedAccessGrant"
      WHERE "userId"=${userId} AND "approvalStatus"='APPROVED' AND "revokedAt" IS NULL AND ("expiresAt" IS NULL OR "expiresAt">CURRENT_TIMESTAMP)
      AND ${permission}=ANY("permissions")
      AND ("dojoId"=${dojoId} OR (${!permission.startsWith('enrollments.')} AND "organizationId" IS NOT NULL AND "organizationId"=${dojo.organizationId}))
      AND ("examCallId" IS NULL OR ${permission} IN ('dojo.directory.read','exam.board.read') OR "examCallId"=${examCallId ?? null})
      FOR SHARE`;
    if (!grants.length)
      throw new ForbiddenException(
        'No tienes este permiso vigente en este dojo',
      );
  }
  async directory(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, email: true },
    });
    if (!user || reservedAccount(user.email)) return [];
    let eligible = user?.role === UserRole.ADMIN;
    if (!eligible) {
      try {
        await assertFunctionAccount(this.prisma, userId);
        eligible = true;
      } catch (e) {
        if (!(e instanceof ForbiddenException)) throw e;
      }
    }
    const grants = eligible
      ? await this.prisma.scopedAccessGrant.findMany({
          where: {
            ...this.active(userId),
            permissions: { has: 'dojo.directory.read' },
          },
        })
      : [];
    const where: Prisma.DojoWhereInput =
      user?.role === UserRole.ADMIN
        ? {}
        : {
            OR: [
              {
                memberships: {
                  some: { userId, role: { in: ['PROFESSOR', 'INSTRUCTOR'] } },
                },
              },
              {
                id: { in: grants.flatMap((g) => (g.dojoId ? [g.dojoId] : [])) },
              },
              {
                organizationId: {
                  in: grants.flatMap((g) =>
                    g.organizationId ? [g.organizationId] : [],
                  ),
                },
              },
            ],
          };
    const schools = await this.prisma.dojo.findMany({
      where,
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        organizationId: true,
        organization: { select: { name: true } },
        style: { select: { name: true } },
      },
    });
    return schools.map((d) => ({ ...d, academicOnly: true }));
  }
  async list(userId?: string, pending = false) {
    return this.prisma.scopedAccessGrant.findMany({
      where: {
        ...(userId ? { userId } : {}),
        ...(pending ? pendingAccessGrantWhere() : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        user: { select: { name: true, email: true } },
        organization: { select: { name: true } },
        dojo: { select: { name: true } },
      },
    });
  }
  async create(
    actorId: string,
    data: {
      userId: string;
      profile: string;
      permissions: string[];
      organizationId?: string;
      dojoId?: string;
      expiresAt?: string;
      examCallId?: string;
      reason: string;
    },
  ) {
    if (data.reason.trim().length < 5)
      throw new BadRequestException('Explica el motivo de la asignación');
    if (Boolean(data.organizationId) === Boolean(data.dojoId))
      throw new BadRequestException(
        'Selecciona una organización o un dojo, no ambos',
      );
    if (!Object.hasOwn(SCOPED_PROFILES, data.profile))
      throw new BadRequestException('Perfil inválido');
    const allowed = new Set<string>(SCOPED_PERMISSIONS.map((p) => p.id));
    const permissions = [...new Set(data.permissions)];
    if (!permissions.length || permissions.some((p) => !allowed.has(p)))
      throw new BadRequestException('Permisos inválidos');
    if (
      data.organizationId &&
      permissions.some((p) => p.startsWith('enrollments.'))
    )
      throw new BadRequestException(
        'La revisión de inscripciones se asigna a una escuela específica.',
      );
    for (const item of SCOPED_PERMISSIONS)
      if (
        permissions.includes(item.id) &&
        item.requires.some((p) => !permissions.includes(p))
      )
        throw new BadRequestException(
          'La acción requiere sus permisos de lectura',
        );
    if (
      data.examCallId &&
      (!data.dojoId ||
        !data.expiresAt ||
        permissions.some((p) => !ACADEMIC.includes(p)))
    )
      throw new BadRequestException(
        'Una convocatoria requiere un dojo, vencimiento y permisos exclusivamente académicos',
      );
    const sensitive = SCOPED_PERMISSIONS.some(
      (p) => p.sensitive && permissions.includes(p.id),
    );
    const expiresAt = data.expiresAt ? new Date(data.expiresAt) : null;
    if (
      expiresAt &&
      (!Number.isFinite(expiresAt.getTime()) ||
        expiresAt.getTime() <= Date.now())
    )
      throw new BadRequestException('El vencimiento debe ser futuro');
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: data.userId },
        select: { id: true, accessMode: true, role: true, email: true },
      });
      if (
        !user ||
        user.accessMode === 'MANAGED' ||
        user.role === 'ADMIN' ||
        reservedAccount(user.email)
      )
        throw new BadRequestException(
          'Selecciona una cuenta real e independiente sin administración global',
        );
      await assertFunctionAccount(tx, data.userId, false);
      if (
        data.dojoId &&
        !(await tx.dojo.findUnique({
          where: { id: data.dojoId },
          select: { id: true },
        }))
      )
        throw new NotFoundException('Dojo no encontrado');
      if (
        data.organizationId &&
        !(await tx.organization.findUnique({
          where: { id: data.organizationId },
          select: { id: true },
        }))
      )
        throw new NotFoundException('Organización no encontrada');
      if (
        data.examCallId &&
        !(await tx.examCall.findFirst({
          where: {
            id: data.examCallId,
            dojoId: data.dojoId,
            status: 'PENDING',
          },
          select: { id: true },
        }))
      )
        throw new NotFoundException(
          'Convocatoria pendiente no encontrada en este dojo',
        );
      const grant = await tx.scopedAccessGrant.create({
        data: {
          userId: data.userId,
          profile: data.profile,
          examCallId: data.examCallId || null,
          approvalStatus: sensitive ? 'PENDING' : 'APPROVED',
          permissions,
          organizationId: data.organizationId || null,
          dojoId: data.dojoId || null,
          expiresAt,
          createdById: actorId,
          reason: data.reason.trim(),
        },
      });
      await tx.accessPolicyEvent.create({
        data: {
          actorId,
          subjectId: data.userId,
          grantId: grant.id,
          action: sensitive ? 'permission.requested' : 'permission.granted',
          scope: data.dojoId
            ? 'DOJO:' + data.dojoId
            : 'ORGANIZATION:' + data.organizationId,
          permissions,
        },
      });
      return grant;
    });
  }
  async revoke(actorId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "ScopedAccessGrant" WHERE "id"=${id} FOR UPDATE`;
      const grant = await tx.scopedAccessGrant.findUnique({ where: { id } });
      if (!grant) throw new NotFoundException('Asignación no encontrada');
      if (grant.revokedAt) return { ok: true };
      await tx.scopedAccessGrant.update({
        where: { id },
        data: { revokedAt: new Date(), revokedById: actorId },
      });
      await tx.accessPolicyEvent.create({
        data: {
          actorId,
          subjectId: grant.userId,
          grantId: id,
          action: 'permission.revoked',
          scope: grant.dojoId
            ? 'DOJO:' + grant.dojoId
            : 'ORGANIZATION:' + grant.organizationId,
          permissions: grant.permissions,
        },
      });
      return { ok: true };
    });
  }
  async examScope(
    userId: string,
    dojoId: string,
    permission: 'exam.board.read' | 'exam.result.write',
  ): Promise<string[] | null> {
    await this.assertAcademic(userId, dojoId, 'exam.board.read');
    const [user, member, dojo] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { role: true },
      }),
      this.prisma.dojoMembership.findUnique({
        where: { userId_dojoId: { userId, dojoId } },
        select: { role: true },
      }),
      this.prisma.dojo.findUniqueOrThrow({
        where: { id: dojoId },
        select: { organizationId: true },
      }),
    ]);
    if (
      user.role === 'ADMIN' ||
      (member && ['PROFESSOR', 'INSTRUCTOR'].includes(member.role))
    )
      return null;
    const grants = await this.prisma.scopedAccessGrant.findMany({
      where: {
        ...this.active(userId),
        permissions: { has: permission },
        AND: [
          {
            OR: [
              { dojoId },
              ...(dojo.organizationId
                ? [{ organizationId: dojo.organizationId }]
                : []),
            ],
          },
        ],
      },
      select: { examCallId: true },
    });
    return grants.some((g) => !g.examCallId)
      ? null
      : grants.flatMap((g) => (g.examCallId ? [g.examCallId] : []));
  }
  async decide(actorId: string, id: string, approve: boolean, reason: string) {
    if (reason.trim().length < 5)
      throw new BadRequestException('Explica la decisión');
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "ScopedAccessGrant" WHERE "id"=${id} FOR UPDATE`;
      const grant = await tx.scopedAccessGrant.findUnique({ where: { id } });
      if (!grant) throw new NotFoundException('Asignación no encontrada');
      if (grant.approvalStatus !== 'PENDING' || grant.revokedAt)
        throw new ConflictException('La solicitud ya no está pendiente');
      if (
        approve &&
        (grant.createdById === actorId || grant.userId === actorId)
      )
        throw new ForbiddenException(
          'La segunda aprobación debe realizarla otro administrador',
        );
      if (approve) {
        if (grant.expiresAt && grant.expiresAt <= new Date())
          throw new ConflictException('La solicitud venció');
        const target = await tx.user.findUnique({
          where: { id: grant.userId },
          select: { role: true, email: true, accessMode: true },
        });
        if (
          !target ||
          target.role === 'ADMIN' ||
          target.accessMode === 'MANAGED' ||
          reservedAccount(target.email)
        )
          throw new ConflictException('La cuenta ya no es elegible');
        await assertFunctionAccount(tx, grant.userId, false);
        if (
          grant.examCallId &&
          !(await tx.examCall.findFirst({
            where: {
              id: grant.examCallId,
              dojoId: grant.dojoId!,
              status: 'PENDING',
            },
          }))
        )
          throw new ConflictException('La convocatoria ya no está pendiente');
      }
      const updated = await tx.scopedAccessGrant.update({
        where: { id },
        data: {
          approvalStatus: approve ? 'APPROVED' : 'REJECTED',
          approvedById: actorId,
          approvedAt: new Date(),
          decisionReason: reason.trim(),
        },
      });
      await tx.accessPolicyEvent.create({
        data: {
          actorId,
          subjectId: grant.userId,
          grantId: id,
          action: approve ? 'permission.approved' : 'permission.rejected',
          scope: grant.dojoId
            ? 'DOJO:' + grant.dojoId
            : 'ORGANIZATION:' + grant.organizationId,
          permissions: grant.permissions,
        },
      });
      return updated;
    });
  }
  async check(userId: string, dojoId: string) {
    const result: Record<string, boolean> = {};
    for (const p of SCOPED_PERMISSIONS) {
      try {
        await this.assertAcademic(userId, dojoId, p.id);
        result[p.id] = true;
      } catch (e) {
        if (!(e instanceof ForbiddenException)) throw e;
        result[p.id] = false;
      }
    }
    return {
      permissions: result,
      grantsManagement: SCOPED_PERMISSIONS.some(
        (p) => !ACADEMIC.includes(p.id) && result[p.id],
      ),
      explanation:
        'Solo se permiten las acciones marcadas. Los permisos se suman a las membresías propias. Una convocatoria específica se comprueba al evaluar.',
    };
  }
}
