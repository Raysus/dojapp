import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { DojoRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from '../authorization/authorization.service';
import { CreateContentDto } from './dto/create-content.dto';
import {
  dojoContentWhere,
  isContentInDojoScope,
  isContentOpenToGrade,
  studentContentWhere,
  type ContentScopeDojo,
} from './content-visibility';

const DOJO_SCOPE_SELECT = {
  id: true,
  styleId: true,
  organizationId: true,
} as const;

@Injectable()
export class ContentsService {
  constructor(
    private prisma: PrismaService,
    private authz: AuthorizationService,
  ) {}

  private async scopeDojo(dojoId: string): Promise<ContentScopeDojo> {
    const dojo = await this.prisma.dojo.findUnique({
      where: { id: dojoId },
      select: DOJO_SCOPE_SELECT,
    });
    if (!dojo) throw new NotFoundException('La escuela no existe');
    return dojo;
  }

  /** Organization this user may publish to from this school, if they represent it. */
  async representedOrganization(userId: string, dojo: ContentScopeDojo) {
    if (!dojo.organizationId) return null;
    const rep = await this.prisma.organizationRepresentative.findUnique({
      where: {
        organizationId_userId: { organizationId: dojo.organizationId, userId },
      },
      select: { organization: { select: { id: true, name: true } } },
    });
    return rep?.organization ?? null;
  }

  async publishOptions(dojoId: string, userId: string) {
    await this.authz.assertDojoRole(userId, dojoId, [
      DojoRole.INSTRUCTOR,
      DojoRole.PROFESSOR,
    ]);
    const dojo = await this.scopeDojo(dojoId);
    return { organization: await this.representedOrganization(userId, dojo) };
  }

  async create(
    dojoId: string,
    userId: string,
    data: CreateContentDto,
    gradeId = data.gradeId,
  ) {
    await this.authz.assertDojoRole(userId, dojoId, [
      DojoRole.INSTRUCTOR,
      DojoRole.PROFESSOR,
    ]);
    const dojo = await this.scopeDojo(dojoId);

    if (gradeId) {
      const grade = await this.prisma.grade.findUnique({
        where: { id: gradeId },
        select: { styleId: true },
      });
      if (!grade || grade.styleId !== dojo.styleId) {
        throw new ForbiddenException('Grado no pertenece a la escuela');
      }
    }

    let scope: { dojoId: string | null; organizationId: string | null } = {
      dojoId: dojo.id,
      organizationId: null,
    };
    if (data.scope === 'ORGANIZATION') {
      const organization = await this.representedOrganization(userId, dojo);
      if (!organization) {
        throw new ForbiddenException(
          'Solo el representante de la organización publica material para todas sus escuelas',
        );
      }
      scope = { dojoId: null, organizationId: organization.id };
    }

    return this.prisma.content.create({
      data: {
        title: data.title,
        type: data.type,
        url: data.url,
        body: data.body,
        styleId: dojo.styleId,
        gradeId: gradeId ?? null,
        staffOnly: data.staffOnly ?? false,
        ...scope,
        createdById: userId,
      },
    });
  }

  async getByDojo(dojoId: string, userId: string) {
    const membership = await this.authz.assertUserInDojo(userId, dojoId);
    const dojo = await this.scopeDojo(dojoId);

    if (membership.role !== DojoRole.STUDENT) {
      return this.prisma.content.findMany({
        where: dojoContentWhere(dojo),
        orderBy: { title: 'asc' },
      });
    }

    const studentGrade = await this.prisma.studentGrade.findUnique({
      where: { userId_dojoId: { userId, dojoId } },
      select: { grade: { select: { order: true } } },
    });
    if (!studentGrade) {
      throw new ForbiddenException('El alumno no tiene grado asignado');
    }

    return this.prisma.content.findMany({
      where: studentContentWhere(dojo, studentGrade.grade.order),
      orderBy: { title: 'asc' },
    });
  }

  async findVisibleForStudent(dojoId: string, userId: string) {
    await this.authz.assertUserInDojo(userId, dojoId);
    const dojo = await this.scopeDojo(dojoId);

    const studentGrade = await this.prisma.studentGrade.findUnique({
      where: { userId_dojoId: { userId, dojoId } },
      include: { grade: true },
    });
    if (!studentGrade?.grade) {
      throw new ForbiddenException('El alumno no tiene grado asignado');
    }

    return this.prisma.content.findMany({
      where: studentContentWhere(dojo, studentGrade.grade.order),
    });
  }

  async completeContent(contentId: string, userId: string) {
    const content = await this.prisma.content.findUnique({
      where: { id: contentId },
      select: {
        id: true,
        styleId: true,
        dojoId: true,
        organizationId: true,
        staffOnly: true,
        grade: { select: { order: true } },
      },
    });
    if (!content || content.staffOnly) {
      throw new ForbiddenException('Contenido no existe');
    }

    const studentGrades = await this.prisma.studentGrade.findMany({
      where: { userId, dojo: { styleId: content.styleId } },
      include: { grade: true, dojo: { select: DOJO_SCOPE_SELECT } },
    });
    const allowed = studentGrades.some(
      (sg) =>
        isContentInDojoScope(content, sg.dojo) &&
        isContentOpenToGrade(content.grade?.order ?? null, sg.grade.order),
    );
    if (!allowed) {
      throw new ForbiddenException('Contenido no disponible para tu grado');
    }

    return this.prisma.studentContent.upsert({
      where: { userId_contentId: { userId, contentId } },
      update: { completed: true },
      create: { userId, contentId, completed: true },
    });
  }

  async listForStudent(dojoId: string, userId: string) {
    const membership = await this.authz.getMembership(userId, dojoId);
    if (!membership) {
      throw new ForbiddenException('No perteneces a esta escuela');
    }

    const studentGrade = await this.prisma.studentGrade.findUnique({
      where: { userId_dojoId: { userId, dojoId } },
      include: { grade: true },
    });
    if (!studentGrade?.grade) {
      return [];
    }

    const contents = await this.prisma.content.findMany({
      where: studentContentWhere(membership.dojo, studentGrade.grade.order),
      include: {
        studentContents: { where: { userId }, select: { completed: true } },
      },
    });

    return contents.map((content) => ({
      id: content.id,
      title: content.title,
      type: content.type,
      completed: content.studentContents[0]?.completed ?? false,
    }));
  }

  async getUnlockedForStudent(dojoId: string, userId: string) {
    await this.authz.assertStudentInDojo(userId, dojoId);
  }

  async createForGrade(
    dojoId: string,
    gradeId: string,
    userId: string,
    dto: CreateContentDto,
  ) {
    return this.create(dojoId, userId, dto, gradeId);
  }

  async getByGrade(dojoId: string, gradeId: string) {
    const dojo = await this.scopeDojo(dojoId);
    return this.prisma.content.findMany({
      where: { AND: [dojoContentWhere(dojo), { gradeId }] },
      orderBy: { title: 'asc' },
    });
  }
}
