import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Controller,
  Get,
  Param,
  Post,
  Body,
  Req,
  UseGuards,
} from '@nestjs/common';
import { DojoRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { CreateContentDto } from './dto/create-content.dto';
import { ContentsService } from './contents.service';

@Controller('dojos/:dojoId/contents')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class ContentsController {
  constructor(private readonly contentsService: ContentsService) {}

  /**
   * List visible contents for the current user (student gets filtered, staff sees all).
   */
  @Get()
  @DojoRoles(DojoRole.STUDENT, DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  listVisible(
    @Param('dojoId') dojoId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.contentsService.getByDojo(dojoId, req.user.sub);
  }

  /**
   * Create content inside dojo (professor/instructor).
   */
  @Post()
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  create(
    @Param('dojoId') dojoId: string,
    @Body() dto: CreateContentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.contentsService.create(dojoId, req.user.sub, dto);
  }

  /**
   * Student marks a content as completed (idempotent).
   */
  @Post(':contentId/complete')
  @DojoRoles(DojoRole.STUDENT)
  complete(
    @Param('contentId') contentId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.contentsService.completeContent(contentId, req.user.sub);
  }

  /**
   * Create content for a grade (professor/instructor).
   */
  @Post('grades/:gradeId')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  createForGrade(
    @Param('dojoId') dojoId: string,
    @Param('gradeId') gradeId: string,
    @Body() dto: CreateContentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.contentsService.createForGrade(
      dojoId,
      gradeId,
      req.user.sub,
      dto,
    );
  }

  /**
   * List contents for a grade (professor/instructor).
   */
  @Get('grades/:gradeId')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  listByGrade(
    @Param('dojoId') dojoId: string,
    @Param('gradeId') gradeId: string,
  ) {
    return this.contentsService.getByGrade(dojoId, gradeId);
  }
}

@Controller('dojos/:dojoId/content-options')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class ContentOptionsController {
  constructor(private readonly contentsService: ContentsService) {}

  /** Where this professor may publish: own school always, organization if they represent it. */
  @Get()
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  options(@Param('dojoId') dojoId: string, @Req() req: AuthenticatedRequest) {
    return this.contentsService.publishOptions(dojoId, req.user.sub);
  }
}
