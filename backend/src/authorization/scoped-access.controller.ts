import { RequestAuditService } from '../request-audit/request-audit.service';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Roles } from './decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedRequest } from '../auth/authenticated-request';
import { PrismaService } from '../prisma/prisma.service';
import { ScopedAccessService } from './scoped-access.service';

class CreateScopedGrantDto {
  @IsUUID() userId!: string;
  @IsIn([
    'DIRECTOR',
    'EXAMINER',
    'OBSERVER',
    'CUSTOM',
    'FINANCE',
    'DOCUMENTS',
    'TEAM',
  ])
  profile!: string;
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  permissions!: string[];
  @IsOptional() @IsUUID() organizationId?: string;
  @IsOptional() @IsUUID() dojoId?: string;
  @IsOptional() @IsUUID() examCallId?: string;
  @IsOptional() @IsDateString() expiresAt?: string;
  @IsString() @MinLength(5) @MaxLength(300) reason!: string;
}

class AccessDecisionDto {
  @IsString() @MinLength(5) @MaxLength(300) reason!: string;
}

@Controller('admin/access')
@UseGuards(JwtAuthGuard)
@Roles('ADMIN')
export class ScopedAccessAdminController {
  constructor(
    private readonly access: ScopedAccessService,
    private readonly prisma: PrismaService,
    private readonly journal: RequestAuditService,
  ) {}
  @Get('catalog') catalog() {
    return this.access.catalog();
  }
  @Get('grants') list(
    @Query('userId') userId?: string,
    @Query('pending') pending?: string,
  ) {
    return this.access.list(userId, pending === '1');
  }
  @Post('grants') create(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateScopedGrantDto,
  ) {
    return this.access.create(req.user.sub, dto);
  }
  @Patch('grants/:id/revoke') revoke(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.access.revoke(req.user.sub, id);
  }
  @Post('grants/:id/approve') approve(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AccessDecisionDto,
  ) {
    return this.access.decide(req.user.sub, id, true, dto.reason);
  }
  @Post('grants/:id/reject') reject(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AccessDecisionDto,
  ) {
    return this.access.decide(req.user.sub, id, false, dto.reason);
  }
  @Get('alerts') alerts() {
    return this.journal.alerts();
  }
  @Post('alerts/:id/acknowledge') acknowledge(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.journal.acknowledge(id, req.user.sub);
  }
  @Get('exam-calls/:dojoId') examCalls(
    @Param('dojoId', ParseUUIDPipe) dojoId: string,
  ) {
    return this.prisma.examCall.findMany({
      where: { dojoId, status: 'PENDING' },
      select: {
        id: true,
        user: { select: { name: true } },
        targetGrade: { select: { name: true } },
      },
      orderBy: { calledAt: 'asc' },
      take: 200,
    });
  }
  @Get('check/:userId/:dojoId') check(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Param('dojoId', ParseUUIDPipe) dojoId: string,
  ) {
    return this.access.check(userId, dojoId);
  }
  @Get('audit') async audit(@Query('before') before?: string) {
    const [date, id] = before?.split('|') ?? [];
    if (
      before &&
      (!Number.isFinite(Date.parse(date)) || !/^[a-f0-9-]{36}$/.test(id || ''))
    )
      throw new BadRequestException('Cursor inválido');
    const cutoff = before ? new Date(date) : undefined;
    const where = cutoff
      ? {
          OR: [
            { createdAt: { lt: cutoff } },
            { createdAt: cutoff, id: { lt: id } },
          ],
        }
      : {};
    const [permissions, schools, requests] = await Promise.all([
      this.prisma.accessPolicyEvent.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 101,
      }),
      this.prisma.auditEvent.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 101,
        select: {
          id: true,
          createdAt: true,
          actorId: true,
          dojoId: true,
          action: true,
          entity: true,
          entityId: true,
          summary: true,
        },
      }),
      this.prisma.requestAudit.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 101,
      }),
    ]);
    const all = [
      ...requests.map((e) => ({
        ...e,
        source: 'HTTP',
        action: e.method + ' ' + e.route,
        scope:
          (e.dojoId || 'Cuenta') +
          ' · ' +
          e.outcome +
          ' · ' +
          (e.status ?? 'sin confirmar'),
      })),
      ...permissions.map((e) => ({ ...e, source: 'Permisos' })),
      ...schools.map((e) => ({ ...e, source: 'Dojirapp' })),
    ].sort(
      (a, b) =>
        b.createdAt.getTime() - a.createdAt.getTime() ||
        b.id.localeCompare(a.id),
    );
    return {
      items: all.slice(0, 100),
      next:
        all.length > 100
          ? all[99].createdAt.toISOString() + '|' + all[99].id
          : null,
    };
  }
}

@Controller('authorization')
@UseGuards(JwtAuthGuard)
export class ScopedAccessUserController {
  constructor(private readonly access: ScopedAccessService) {}
  @Get('directory') @Header('Cache-Control', 'private, no-store') directory(
    @Req() req: AuthenticatedRequest,
  ) {
    return this.access.directory(req.user.sub);
  }
  @Get('dojos/:dojoId/checks')
  @Header('Cache-Control', 'private, no-store')
  check(
    @Req() req: AuthenticatedRequest,
    @Param('dojoId', ParseUUIDPipe) dojoId: string,
  ) {
    return this.access.check(req.user.sub, dojoId);
  }
}
