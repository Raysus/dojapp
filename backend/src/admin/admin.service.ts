import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { uniqueDojoSlug } from '../common/slug';
import { BillingService } from '../billing/billing.service';
import * as bcrypt from 'bcrypt';
import { DojoRole, UserRole, Prisma } from '@prisma/client';
import { RegistryUsersQueryDto } from './dto/admin.dto';
import { APP_PROFILES, CONTENT_TYPES, DOJO_PROFILES } from './ops.catalog';
import { pendingAccessGrantWhere } from '../authorization/scoped-access.service';

// Keep public demonstration accounts out of operational totals and search.
const operationalUsers: Prisma.UserWhereInput = {
  NOT: {
    OR: [
      { email: { endsWith: '@demo.dojirapp.cl', mode: 'insensitive' } },
      {
        AND: [
          { email: { startsWith: 'demo.', mode: 'insensitive' } },
          { email: { endsWith: '@dojirapp.cl', mode: 'insensitive' } },
        ],
      },
      {
        email: {
          in: ['alumno@dojo.cl', 'sensei@dojo.cl', 'admin@dojo.cl'],
          mode: 'insensitive',
        },
      },
    ],
  },
};
const registrySelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  createdAt: true,
  dojoMemberships: {
    select: { dojoId: true, role: true, dojo: { select: { name: true } } },
  },
  studentGrades: {
    select: {
      dojoId: true,
      gradeId: true,
      grade: { select: { name: true, order: true } },
    },
  },
} satisfies Prisma.UserSelect;

@Injectable()
export class AdminService {
  constructor(
    private prisma: PrismaService,
    private billing: BillingService,
  ) {}

  health() {
    return {
      ok: true,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    };
  }

  async registryUsers(query: RegistryUsersQueryDto) {
    const page = query.page ?? 1,
      pageSize = query.pageSize ?? 20;
    const q = query.q?.trim();
    const where: Prisma.UserWhereInput = {
      AND: [
        operationalUsers,
        ...(q
          ? [
              {
                OR: [
                  { name: { contains: q, mode: 'insensitive' as const } },
                  { email: { contains: q, mode: 'insensitive' as const } },
                ],
              },
            ]
          : []),
        ...(query.role ? [{ role: query.role }] : []),
      ],
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: registrySelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.user.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async registryUser(id: string) {
    const user = await this.prisma.user.findFirst({
      where: { AND: [{ id }, operationalUsers] },
      select: {
        ...registrySelect,
        mfaEnabledAt: true,
        _count: { select: { attendances: true, contentsCreated: true } },
      },
    });
    if (!user)
      throw new NotFoundException(
        'La cuenta no está disponible en el registro operativo',
      );
    const { mfaEnabledAt, ...safe } = user;
    return { ...safe, mfaEnabled: Boolean(mfaEnabledAt) };
  }

  async registrySummary() {
    const [
      users,
      unassigned,
      adminsWithoutMfa,
      dojos,
      unresolvedErrors,
      privacy,
      pendingApprovals,
    ] = await this.prisma.$transaction([
      this.prisma.user.count({ where: operationalUsers }),
      this.prisma.user.count({
        where: {
          AND: [
            operationalUsers,
            { dojoMemberships: { none: {} }, role: { not: 'ADMIN' } },
          ],
        },
      }),
      this.prisma.user.count({
        where: {
          AND: [operationalUsers, { role: 'ADMIN', mfaEnabledAt: null }],
        },
      }),
      this.prisma.dojo.findMany({
        select: {
          id: true,
          name: true,
          slug: true,
          _count: { select: { memberships: true } },
          memberships: {
            where: { role: 'PROFESSOR' },
            select: { userId: true },
            take: 1,
          },
        },
      }),
      this.prisma.appError.count({ where: { resolvedAt: null } }),
      this.prisma.privacyRequest.count({ where: { status: 'OPEN' } }),
      this.prisma.scopedAccessGrant.count({
        where: pendingAccessGrantWhere(),
      }),
    ]);
    return {
      users,
      unassigned,
      adminsWithoutMfa,
      unresolvedErrors,
      privacy,
      pendingApprovals,
      dojos: dojos.length,
      schools: dojos.map((d) => ({
        id: d.id,
        name: d.name,
        systemDemo: d.slug === 'demo-kaizen',
        members: d._count.memberships,
        withoutProfessor: d.memberships.length === 0,
      })),
      generatedAt: new Date().toISOString(),
    };
  }

  async stats() {
    const [
      users,
      dojos,
      contents,
      memberships,
      studentContents,
      completedStudentContents,
      attendances,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.dojo.count(),
      this.prisma.content.count(),
      this.prisma.dojoMembership.count(),
      this.prisma.studentContent.count(),
      this.prisma.studentContent.count({ where: { completed: true } }),
      this.prisma.attendance.count(),
    ]);

    return {
      users,
      dojos,
      contents,
      memberships,
      studentContents,
      completedStudentContents,
      attendances,
    };
  }

  async listUsers() {
    return this.prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
        dojoMemberships: {
          select: {
            dojoId: true,
            role: true,
            dojo: { select: { name: true } },
          },
        },
        studentGrades: {
          select: {
            dojoId: true,
            gradeId: true,
            grade: { select: { name: true, order: true } },
          },
        },
      },
      take: 200,
    });
  }

  async listStyles() {
    return this.prisma.style.findMany({
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        description: true,
        createdAt: true,
        _count: { select: { dojos: true, grades: true } },
      },
      take: 200,
    });
  }

  async createStyle(body: { name: string; description?: string }) {
    const name = body.name?.trim();
    if (!name) throw new BadRequestException('El nombre es obligatorio');

    const existing = await this.prisma.style.findUnique({ where: { name } });
    if (existing)
      throw new BadRequestException('Ya existe un estilo con ese nombre');

    return this.prisma.style.create({
      data: {
        name,
        art: name,
        description: body.description?.trim() || null,
      },
      select: {
        id: true,
        name: true,
        description: true,
        createdAt: true,
      },
    });
  }

  async listDojos() {
    return this.prisma.dojo.findMany({
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        slug: true,
        styleId: true,
        organizationId: true,
        style: { select: { id: true, name: true } },
        organization: { select: { id: true, name: true, slug: true } },
        subscription: {
          select: {
            status: true,
            plan: {
              select: {
                id: true,
                name: true,
                slug: true,
                maxActiveStudents: true,
              },
            },
          },
        },
        _count: { select: { memberships: true } },
      },
      take: 200,
    });
  }

  async createDojo(body: { name: string; styleId: string }) {
    const name = body.name?.trim();
    if (!name) throw new BadRequestException('El nombre es obligatorio');
    if (!body.styleId)
      throw new BadRequestException('El estilo es obligatorio');

    const style = await this.prisma.style.findUnique({
      where: { id: body.styleId },
      select: { id: true },
    });
    if (!style) throw new BadRequestException('Estilo no existe');

    const existing = await this.prisma.dojo.findFirst({ where: { name } });
    if (existing)
      throw new BadRequestException('Ya existe una escuela con ese nombre');

    return this.prisma.dojo
      .create({
        data: {
          name,
          styleId: body.styleId,
          slug: await uniqueDojoSlug(this.prisma, name),
        },
        select: {
          id: true,
          name: true,
          styleId: true,
          style: { select: { id: true, name: true } },
        },
      })
      .then(async (dojo) => {
        await this.billing.ensureDefaultSubscription(dojo.id);
        return dojo;
      });
  }

  async listGrades(dojoId: string) {
    const dojo = await this.prisma.dojo.findUnique({
      where: { id: dojoId },
      select: { styleId: true },
    });
    if (!dojo) throw new BadRequestException('Dojo no existe');

    return this.prisma.grade.findMany({
      where: { styleId: dojo.styleId },
      orderBy: { order: 'asc' },
      select: { id: true, name: true, order: true },
    });
  }

  async listGradesByStyle(styleId: string) {
    const style = await this.prisma.style.findUnique({
      where: { id: styleId },
      select: { id: true },
    });
    if (!style) throw new BadRequestException('Estilo no existe');

    return this.prisma.grade.findMany({
      where: { styleId },
      orderBy: { order: 'asc' },
      select: { id: true, name: true, order: true, styleId: true },
    });
  }

  async createGrade(body: { styleId: string; name: string; order: number }) {
    const name = body.name?.trim();
    if (!name) throw new BadRequestException('El nombre es obligatorio');
    if (!body.styleId)
      throw new BadRequestException('El estilo es obligatorio');
    if (!Number.isInteger(body.order) || body.order < 1) {
      throw new BadRequestException('El orden debe ser un entero ≥ 1');
    }

    const style = await this.prisma.style.findUnique({
      where: { id: body.styleId },
      select: { id: true },
    });
    if (!style) throw new BadRequestException('Estilo no existe');

    const clash = await this.prisma.grade.findFirst({
      where: {
        styleId: body.styleId,
        OR: [{ name }, { order: body.order }],
      },
    });
    if (clash) {
      throw new BadRequestException(
        clash.name === name
          ? 'Ya existe un grado con ese nombre en este estilo'
          : 'Ya existe un grado con ese orden en este estilo',
      );
    }

    return this.prisma.grade.create({
      data: {
        styleId: body.styleId,
        name,
        order: body.order,
      },
      select: { id: true, name: true, order: true, styleId: true },
    });
  }

  async createContent(
    dojoId: string,
    adminUserId: string,
    body: {
      title: string;
      type: 'PDF' | 'VIDEO' | 'TEXT' | 'LINK';
      url?: string;
      body?: string;
      gradeId?: string;
      staffOnly?: boolean;
    },
  ) {
    const dojo = await this.prisma.dojo.findUnique({
      where: { id: dojoId },
      select: { styleId: true },
    });
    if (!dojo) throw new BadRequestException('Dojo no existe');

    if (body.gradeId) {
      const grade = await this.prisma.grade.findUnique({
        where: { id: body.gradeId },
        select: { styleId: true },
      });
      if (!grade || grade.styleId !== dojo.styleId) {
        throw new BadRequestException('Grado no pertenece a la escuela');
      }
    }

    return this.prisma.content.create({
      data: {
        title: body.title,
        type: body.type,
        url: body.url,
        body: body.body,
        styleId: dojo.styleId,
        gradeId: body.gradeId ?? null,
        staffOnly: body.staffOnly ?? false,
        createdById: adminUserId,
      },
    });
  }

  async createUser(body: {
    email: string;
    password: string;
    name: string;
    role: UserRole;
    dojoId?: string;
    dojoRole?: 'STUDENT' | 'INSTRUCTOR' | 'PROFESSOR';
    gradeId?: string;
  }) {
    const { email, password, name, role, dojoId, dojoRole, gradeId } = body;

    if (!email || !password || !name || !role) {
      throw new BadRequestException('Faltan campos requeridos');
    }

    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) throw new BadRequestException('Email ya existe');

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await this.prisma.user.create({
      data: {
        email,
        password: passwordHash,
        name,
        role,
        mustChangePassword: true,
        emailVerifiedAt: new Date(),
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
      },
    });

    if (dojoId && dojoRole) {
      await this.assignUserToDojo(user.id, { dojoId, dojoRole, gradeId });
    }

    return user;
  }

  async assignUserToDojo(
    userId: string,
    body: {
      dojoId: string;
      dojoRole: 'STUDENT' | 'INSTRUCTOR' | 'PROFESSOR';
      gradeId?: string;
    },
  ) {
    const { dojoId, dojoRole } = body;
    let { gradeId } = body;
    if (!dojoId || !dojoRole)
      throw new BadRequestException('Faltan campos requeridos');

    const [user, dojo] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, role: true },
      }),
      this.prisma.dojo.findUnique({
        where: { id: dojoId },
        select: { id: true, styleId: true },
      }),
    ]);
    if (!user) throw new BadRequestException('Usuario no existe');
    if (!dojo) throw new BadRequestException('Dojo no existe');

    const roleEnum = DojoRole[dojoRole];
    if (!roleEnum) throw new BadRequestException('dojoRole inválido');

    if (roleEnum === DojoRole.STUDENT) {
      await this.billing.assertCanAddStudentSeat(dojoId, userId);
    }

    if (user.role === UserRole.GUARDIAN) {
      await this.prisma.user.update({
        where: { id: userId },
        data: {
          role:
            roleEnum === DojoRole.STUDENT
              ? UserRole.STUDENT
              : UserRole.PROFESSOR,
        },
      });
    }

    await this.prisma.dojoMembership.upsert({
      where: { userId_dojoId: { userId, dojoId } },
      update: { role: roleEnum },
      create: { userId, dojoId, role: roleEnum },
    });

    if (roleEnum === DojoRole.STUDENT) {
      if (!gradeId) {
        const defaultGrade = await this.prisma.grade.findFirst({
          where: { styleId: dojo.styleId },
          orderBy: { order: 'asc' },
        });
        if (!defaultGrade) {
          throw new BadRequestException(
            'La escuela no tiene grados configurados',
          );
        }
        gradeId = defaultGrade.id;
      }

      const grade = await this.prisma.grade.findUnique({
        where: { id: gradeId },
        select: { id: true, styleId: true },
      });
      if (!grade || grade.styleId !== dojo.styleId) {
        throw new BadRequestException('Grado no pertenece a la escuela');
      }

      await this.prisma.studentGrade.upsert({
        where: { userId_dojoId: { userId, dojoId } },
        update: { gradeId },
        create: { userId, dojoId, gradeId },
      });

      await this.prisma.userStyle.upsert({
        where: { userId_styleId: { userId, styleId: dojo.styleId } },
        update: { gradeId },
        create: { userId, styleId: dojo.styleId, gradeId },
      });
    } else {
      await this.prisma.studentGrade.deleteMany({
        where: { userId, dojoId },
      });
    }

    return { ok: true };
  }

  meta() {
    return {
      appProfiles: APP_PROFILES,
      dojoProfiles: DOJO_PROFILES,
      contentTypes: CONTENT_TYPES,
    };
  }

  async listOrganizations() {
    return this.prisma.organization.findMany({
      orderBy: { name: 'asc' },
      select: {
        id: true,
        slug: true,
        name: true,
        fullName: true,
        createdAt: true,
        _count: { select: { dojos: true } },
        representatives: {
          orderBy: { createdAt: 'asc' },
          select: { user: { select: { id: true, name: true, email: true } } },
        },
      },
      take: 200,
    });
  }

  async addOrganizationRepresentative(organizationId: string, userId: string) {
    const [organization, user] = await Promise.all([
      this.prisma.organization.findUnique({
        where: { id: organizationId },
        select: { id: true },
      }),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, role: true },
      }),
    ]);
    if (!organization)
      throw new BadRequestException('La organización no existe');
    if (!user) throw new BadRequestException('El usuario no existe');
    if (user.role !== UserRole.PROFESSOR) {
      throw new BadRequestException('El representante debe ser un profesor');
    }
    await this.prisma.organizationRepresentative.upsert({
      where: { organizationId_userId: { organizationId, userId } },
      update: {},
      create: { organizationId, userId },
    });
    return { ok: true as const };
  }

  async removeOrganizationRepresentative(
    organizationId: string,
    userId: string,
  ) {
    await this.prisma.organizationRepresentative.deleteMany({
      where: { organizationId, userId },
    });
    return { ok: true as const };
  }

  async createOrganization(body: {
    name: string;
    slug?: string;
    fullName?: string;
  }) {
    const name = body.name?.trim();
    if (!name) throw new BadRequestException('El nombre es obligatorio');
    const slug = (body.slug?.trim() || this.slugify(name)).toLowerCase();
    const existing = await this.prisma.organization.findUnique({
      where: { slug },
    });
    if (existing)
      throw new BadRequestException('Ya existe una organización con ese slug');

    return this.prisma.organization.create({
      data: {
        name,
        slug,
        fullName: body.fullName?.trim() || null,
      },
    });
  }

  async updateOrganization(
    id: string,
    body: { name?: string; slug?: string; fullName?: string },
  ) {
    const org = await this.prisma.organization.findUnique({ where: { id } });
    if (!org) throw new NotFoundException('Organización no existe');

    const slug = body.slug?.trim().toLowerCase();
    if (slug && slug !== org.slug) {
      const clash = await this.prisma.organization.findUnique({
        where: { slug },
      });
      if (clash)
        throw new BadRequestException(
          'Ya existe una organización con ese slug',
        );
    }

    return this.prisma.organization.update({
      where: { id },
      data: {
        name: body.name?.trim() || undefined,
        slug: slug || undefined,
        fullName:
          body.fullName === undefined
            ? undefined
            : body.fullName.trim() || null,
      },
    });
  }

  async updateStyle(id: string, body: { name?: string; description?: string }) {
    const style = await this.prisma.style.findUnique({ where: { id } });
    if (!style) throw new NotFoundException('Estilo no existe');

    const name = body.name?.trim();
    if (name && name !== style.name) {
      const clash = await this.prisma.style.findUnique({ where: { name } });
      if (clash)
        throw new BadRequestException('Ya existe un estilo con ese nombre');
    }

    return this.prisma.style.update({
      where: { id },
      data: {
        name: name || undefined,
        description:
          body.description === undefined
            ? undefined
            : body.description.trim() || null,
      },
      select: { id: true, name: true, description: true, createdAt: true },
    });
  }

  async deleteStyle(id: string) {
    const style = await this.prisma.style.findUnique({
      where: { id },
      include: {
        _count: { select: { dojos: true, grades: true, contents: true } },
      },
    });
    if (!style) throw new NotFoundException('Estilo no existe');
    if (style._count.dojos > 0) {
      throw new BadRequestException(
        'No se puede borrar: hay sedes usando este estilo',
      );
    }
    if (style._count.contents > 0) {
      throw new BadRequestException(
        'No se puede borrar: hay contenido en este estilo',
      );
    }

    await this.prisma.grade.deleteMany({ where: { styleId: id } });
    await this.prisma.style.delete({ where: { id } });
    return { ok: true };
  }

  async updateDojo(
    id: string,
    body: { name?: string; styleId?: string; organizationId?: string | null },
  ) {
    const dojo = await this.prisma.dojo.findUnique({ where: { id } });
    if (!dojo) throw new NotFoundException('Dojo no existe');

    const name = body.name?.trim();
    if (name && name !== dojo.name) {
      const clash = await this.prisma.dojo.findFirst({ where: { name } });
      if (clash)
        throw new BadRequestException('Ya existe una escuela con ese nombre');
    }

    if (body.styleId && body.styleId !== dojo.styleId) {
      const style = await this.prisma.style.findUnique({
        where: { id: body.styleId },
      });
      if (!style) throw new BadRequestException('Estilo no existe');
    }

    let organizationId: string | null | undefined = undefined;
    if (body.organizationId !== undefined) {
      organizationId = body.organizationId || null;
      if (organizationId) {
        const org = await this.prisma.organization.findUnique({
          where: { id: organizationId },
        });
        if (!org) throw new BadRequestException('Organización no existe');
      }
    }

    return this.prisma.dojo.update({
      where: { id },
      data: {
        name: name || undefined,
        styleId: body.styleId || undefined,
        organizationId,
      },
      select: {
        id: true,
        name: true,
        styleId: true,
        organizationId: true,
        style: { select: { id: true, name: true } },
        organization: { select: { id: true, name: true, slug: true } },
      },
    });
  }

  async updateGrade(id: string, body: { name?: string; order?: number }) {
    const grade = await this.prisma.grade.findUnique({ where: { id } });
    if (!grade) throw new NotFoundException('Grado no existe');

    const name = body.name?.trim();
    if (name && name !== grade.name) {
      const clash = await this.prisma.grade.findFirst({
        where: { styleId: grade.styleId, name },
      });
      if (clash)
        throw new BadRequestException(
          'Ya existe un grado con ese nombre en este estilo',
        );
    }
    if (body.order != null && body.order !== grade.order) {
      const clash = await this.prisma.grade.findFirst({
        where: { styleId: grade.styleId, order: body.order },
      });
      if (clash)
        throw new BadRequestException(
          'Ya existe un grado con ese orden en este estilo',
        );
    }

    return this.prisma.grade.update({
      where: { id },
      data: {
        name: name || undefined,
        order: body.order,
      },
      select: { id: true, name: true, order: true, styleId: true },
    });
  }

  async deleteGrade(id: string) {
    const grade = await this.prisma.grade.findUnique({
      where: { id },
      include: {
        _count: {
          select: { contents: true, studentGrades: true, userStyles: true },
        },
      },
    });
    if (!grade) throw new NotFoundException('Grado no existe');
    if (grade._count.studentGrades > 0 || grade._count.userStyles > 0) {
      throw new BadRequestException(
        'No se puede borrar: hay alumnos en este grado',
      );
    }
    if (grade._count.contents > 0) {
      throw new BadRequestException(
        'No se puede borrar: hay contenido en este grado',
      );
    }
    await this.prisma.grade.delete({ where: { id } });
    return { ok: true };
  }

  async listContents() {
    return this.prisma.content.findMany({
      orderBy: { createdAt: 'desc' },
      take: 80,
      select: {
        id: true,
        title: true,
        type: true,
        gradeId: true,
        styleId: true,
        staffOnly: true,
        createdAt: true,
        style: { select: { name: true } },
        grade: { select: { name: true, order: true } },
        dojo: { select: { name: true } },
        organization: { select: { name: true } },
      },
    });
  }

  async updateUser(
    userId: string,
    body: { email?: string; name?: string; role?: UserRole; password?: string },
    actorId: string,
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Usuario no existe');

    if (body.role && body.role !== user.role) {
      if (userId === actorId && body.role !== UserRole.ADMIN) {
        throw new ForbiddenException('No puedes quitarte el rol admin');
      }
      if (user.role === UserRole.ADMIN && body.role !== UserRole.ADMIN) {
        await this.assertAnotherAdmin(userId);
      }
    }

    const email = body.email?.trim().toLowerCase();
    if (email && email !== user.email) {
      const clash = await this.prisma.user.findUnique({ where: { email } });
      if (clash) throw new BadRequestException('Email ya existe');
    }

    const data: {
      email?: string;
      name?: string;
      role?: UserRole;
      password?: string;
      mustChangePassword?: boolean;
    } = {};
    if (email) data.email = email;
    if (body.name?.trim()) data.name = body.name.trim();
    if (body.role) data.role = body.role;
    if (body.password) {
      data.password = await bcrypt.hash(body.password, 10);
      data.mustChangePassword = userId !== actorId;
    }

    return this.prisma.user.update({
      where: { id: userId },
      data,
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
      },
    });
  }

  async deleteUser(userId: string, actorId: string) {
    if (userId === actorId) {
      throw new ForbiddenException('No puedes eliminar tu propia cuenta');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Usuario no existe');
    if (user.role === UserRole.ADMIN) {
      await this.assertAnotherAdmin(userId);
    }

    const [attendances, examCalls, ledger, promotions, contents] =
      await Promise.all([
        this.prisma.attendance.count({ where: { userId } }),
        this.prisma.examCall.count({ where: { userId } }),
        this.prisma.ledgerEntry.count({ where: { createdById: userId } }),
        this.prisma.gradePromotion.count({ where: { userId } }),
        this.prisma.content.count({ where: { createdById: userId } }),
      ]);
    if (
      attendances > 0 ||
      examCalls > 0 ||
      ledger > 0 ||
      promotions > 0 ||
      contents > 0
    ) {
      throw new BadRequestException(
        'No se puede borrar: tiene asistencia, exámenes, contenido o caja. Quítalo de las sedes o cambia el correo.',
      );
    }

    await this.prisma.$transaction([
      this.prisma.refreshToken.deleteMany({ where: { userId } }),
      this.prisma.studentContent.deleteMany({ where: { userId } }),
      this.prisma.studentProgressSnapshot.deleteMany({ where: { userId } }),
      this.prisma.studentGrade.deleteMany({ where: { userId } }),
      this.prisma.userStyle.deleteMany({ where: { userId } }),
      this.prisma.dojoMembership.deleteMany({ where: { userId } }),
      this.prisma.user.delete({ where: { id: userId } }),
    ]);
    return { ok: true };
  }

  async unassignUserFromDojo(userId: string, dojoId: string) {
    const membership = await this.prisma.dojoMembership.findUnique({
      where: { userId_dojoId: { userId, dojoId } },
    });
    if (!membership)
      throw new NotFoundException('El usuario no está en esa sede');

    await this.prisma.$transaction([
      this.prisma.studentGrade.deleteMany({ where: { userId, dojoId } }),
      this.prisma.dojoMembership.delete({
        where: { userId_dojoId: { userId, dojoId } },
      }),
    ]);
    return { ok: true };
  }

  private async assertAnotherAdmin(exceptUserId: string) {
    const others = await this.prisma.user.count({
      where: { role: UserRole.ADMIN, id: { not: exceptUserId } },
    });
    if (others < 1) {
      throw new ForbiddenException('Tiene que quedar al menos un admin');
    }
  }

  private slugify(value: string) {
    return (
      value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 48) || 'org'
    );
  }
}
