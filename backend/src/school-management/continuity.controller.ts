import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { DojoRole } from '@prisma/client';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { PlanningService } from './planning.service';
import { CareService } from './care.service';
import { StudentDocumentsService } from './student-documents.service';
import { GroupChangesService } from './group-changes.service';
import {
  CopyBudgetDto,
  CareCaseDto,
  EnabledDto,
  StudentDocumentUploadDto,
  StudentDocumentReviewDto,
  ChangeGroupDto,
  ReviewGroupDto,
} from './continuity.dto';
function fileResponse(
  response: Response,
  file: { name: string; mime: string; bytes: Uint8Array },
) {
  response.set({
    'Content-Type': file.mime,
    'Content-Disposition': `attachment; filename="documento"; filename*=UTF-8''${encodeURIComponent(file.name).replace(/'/g, '%27')}`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "sandbox; default-src 'none'",
  });
  response.send(Buffer.from(file.bytes));
}
@Controller('dojos/:dojoId/management')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class ContinuityController {
  constructor(
    private readonly planning: PlanningService,
    private readonly care: CareService,
    private readonly documents: StudentDocumentsService,
    private readonly groups: GroupChangesService,
  ) {}
  @Post('budgets/copy') @DojoRoles(DojoRole.PROFESSOR) copy(
    @Param('dojoId') d: string,
    @Req() r: AuthenticatedRequest,
    @Body() b: CopyBudgetDto,
  ) {
    return this.planning.copy(d, r.user.sub, b);
  }
  @Get('budgets/forecast')
  @Header('Cache-Control', 'no-store')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  forecast(
    @Param('dojoId') d: string,
    @Req() r: AuthenticatedRequest,
    @Query('month') month: string,
  ) {
    return this.planning.forecast(d, r.user.sub, month ?? '');
  }
  @Get('care')
  @Header('Cache-Control', 'no-store')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  cases(@Param('dojoId') d: string, @Req() r: AuthenticatedRequest) {
    return this.care.board(d, r.user.sub);
  }
  @Get('care/:studentId/history')
  @Header('Cache-Control', 'no-store')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  history(
    @Param('dojoId') d: string,
    @Param('studentId') s: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.care.history(d, r.user.sub, s);
  }
  @Put('care/:studentId')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  saveCase(
    @Param('dojoId') d: string,
    @Param('studentId') s: string,
    @Req() r: AuthenticatedRequest,
    @Body() b: CareCaseDto,
  ) {
    return this.care.save(d, r.user.sub, s, b);
  }
  @Get('student-documents')
  @Header('Cache-Control', 'no-store')
  @DojoRoles(DojoRole.PROFESSOR)
  docBoard(@Param('dojoId') d: string, @Req() r: AuthenticatedRequest) {
    return this.documents.board(d, r.user.sub);
  }
  @Get('student-documents/:studentId')
  @Header('Cache-Control', 'no-store')
  @DojoRoles(DojoRole.PROFESSOR)
  docList(
    @Param('dojoId') d: string,
    @Param('studentId') s: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.documents.list(d, s, r.user.sub, true);
  }
  @Get('student-documents/:studentId/:id/download')
  @DojoRoles(DojoRole.PROFESSOR)
  async download(
    @Param('dojoId') d: string,
    @Param('studentId') s: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
    @Res() response: Response,
  ) {
    fileResponse(
      response,
      await this.documents.download(d, s, r.user.sub, id, true),
    );
  }
  @Post('student-documents/:studentId/:id/review')
  @DojoRoles(DojoRole.PROFESSOR)
  review(
    @Param('dojoId') d: string,
    @Param('studentId') s: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
    @Body() b: StudentDocumentReviewDto,
  ) {
    return this.documents.review(d, s, r.user.sub, id, b);
  }
  @Put('requirements/:id/student-scope') @DojoRoles(DojoRole.PROFESSOR) scope(
    @Param('dojoId') d: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
    @Body() b: EnabledDto,
  ) {
    return this.documents.scope(d, r.user.sub, id, b.enabled);
  }
  @Get('group-changes')
  @Header('Cache-Control', 'no-store')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  groupBoard(@Param('dojoId') d: string, @Req() r: AuthenticatedRequest) {
    return this.groups.board(d, r.user.sub);
  }
  @Post('group-changes/:id/review')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  groupReview(
    @Param('dojoId') d: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
    @Body() b: ReviewGroupDto,
  ) {
    return this.groups.review(d, r.user.sub, id, b);
  }
}
@Controller('management')
@UseGuards(JwtAuthGuard)
export class BranchComparisonController {
  constructor(private readonly planning: PlanningService) {}
  @Get('branches') @Header('Cache-Control', 'no-store') branches(
    @Req() r: AuthenticatedRequest,
    @Query('month') month: string,
  ) {
    return this.planning.branches(r.user.sub, month ?? '');
  }
}
@Controller('student-operations/:dojoId/:studentId')
@UseGuards(JwtAuthGuard)
export class StudentContinuityController {
  constructor(
    private readonly documents: StudentDocumentsService,
    private readonly groups: GroupChangesService,
  ) {}
  @Get('documents') @Header('Cache-Control', 'no-store') list(
    @Param('dojoId') d: string,
    @Param('studentId') s: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.documents.list(d, s, r.user.sub);
  }
  @Post('documents')
  @Throttle({ default: { limit: 10, ttl: 3600000 } })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 3145728, files: 1, fields: 2, fieldSize: 1000 },
    }),
  )
  upload(
    @Param('dojoId') d: string,
    @Param('studentId') s: string,
    @Req() r: AuthenticatedRequest,
    @Body() b: StudentDocumentUploadDto,
    @UploadedFile() f: { buffer: Buffer; size: number; originalname: string },
  ) {
    return this.documents.upload(d, s, r.user.sub, b, f);
  }
  @Post('documents/:id/withdraw') withdraw(
    @Param('dojoId') d: string,
    @Param('studentId') s: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.documents.withdraw(d, s, r.user.sub, id);
  }
  @Get('documents/:id/download') async download(
    @Param('dojoId') d: string,
    @Param('studentId') s: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
    @Res() response: Response,
  ) {
    fileResponse(response, await this.documents.download(d, s, r.user.sub, id));
  }
  @Get('group-changes') @Header('Cache-Control', 'no-store') groupList(
    @Param('dojoId') d: string,
    @Param('studentId') s: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.groups.list(d, s, r.user.sub);
  }
  @Post('group-changes')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  groupRequest(
    @Param('dojoId') d: string,
    @Param('studentId') s: string,
    @Req() r: AuthenticatedRequest,
    @Body() b: ChangeGroupDto,
  ) {
    return this.groups.request(d, s, r.user.sub, b);
  }
  @Post('group-changes/:id/cancel') groupCancel(
    @Param('dojoId') d: string,
    @Param('studentId') s: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.groups.cancel(d, s, r.user.sub, id);
  }
}
@Controller('dojos/:dojoId/document-notices')
@UseGuards(JwtAuthGuard)
export class DocumentNoticesController {
  constructor(private readonly documents: StudentDocumentsService) {}
  @Get() @Header('Cache-Control', 'no-store') read(
    @Param('dojoId') d: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.documents.preference(d, r.user.sub);
  }
  @Put() save(
    @Param('dojoId') d: string,
    @Req() r: AuthenticatedRequest,
    @Body() b: EnabledDto,
  ) {
    return this.documents.preference(d, r.user.sub, b.enabled);
  }
}
