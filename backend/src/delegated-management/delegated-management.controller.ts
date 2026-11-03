import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { IsEmail } from 'class-validator';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedRequest } from '../auth/authenticated-request';
import { StudentDocumentsService } from '../school-management/student-documents.service';
import { StudentDocumentReviewDto } from '../school-management/continuity.dto';
import { DelegatedManagementService } from './delegated-management.service';
class InstructorDto {
  @IsEmail() email!: string;
}
@Controller('authorization/dojos/:dojoId/management')
@UseGuards(JwtAuthGuard)
export class DelegatedManagementController {
  constructor(
    private management: DelegatedManagementService,
    private documentsService: StudentDocumentsService,
  ) {}
  @Get('finance') @Header('Cache-Control', 'private, no-store') finance(
    @Req() r: AuthenticatedRequest,
    @Param('dojoId', ParseUUIDPipe) d: string,
    @Query('month') month: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.management.finance(r.user.sub, d, month, cursor);
  }
  @Get('users') @Header('Cache-Control', 'private, no-store') users(
    @Req() r: AuthenticatedRequest,
    @Param('dojoId', ParseUUIDPipe) d: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.management.roster(r.user.sub, d, cursor);
  }
  @Get('documents') @Header('Cache-Control', 'private, no-store') documents(
    @Req() r: AuthenticatedRequest,
    @Param('dojoId', ParseUUIDPipe) d: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.management.documents(r.user.sub, d, cursor);
  }
  @Get('team') @Header('Cache-Control', 'private, no-store') team(
    @Req() r: AuthenticatedRequest,
    @Param('dojoId', ParseUUIDPipe) d: string,
  ) {
    return this.management.team(r.user.sub, d);
  }
  @Post('team/add') add(
    @Req() r: AuthenticatedRequest,
    @Param('dojoId', ParseUUIDPipe) d: string,
    @Body() b: InstructorDto,
  ) {
    return this.management.instructor(r.user.sub, d, b.email);
  }
  @Post('team/remove') remove(
    @Req() r: AuthenticatedRequest,
    @Param('dojoId', ParseUUIDPipe) d: string,
    @Body() b: InstructorDto,
  ) {
    return this.management.instructor(r.user.sub, d, b.email, true);
  }
  @Get('students/:studentId/documents/:id/download')
  @Header('Cache-Control', 'private, no-store')
  async download(
    @Req() r: AuthenticatedRequest,
    @Param('dojoId', ParseUUIDPipe) d: string,
    @Param('studentId', ParseUUIDPipe) s: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.documentsService.download(
      d,
      s,
      r.user.sub,
      id,
      true,
      true,
    );
    res.setHeader('Content-Type', file.mime);
    res.setHeader(
      'Content-Disposition',
      "attachment; filename*=UTF-8''" + encodeURIComponent(file.name),
    );
    return new StreamableFile(Buffer.from(file.bytes));
  }
  @Post('students/:studentId/documents/:id/review')
  @Header('Cache-Control', 'private, no-store')
  review(
    @Req() r: AuthenticatedRequest,
    @Param('dojoId', ParseUUIDPipe) d: string,
    @Param('studentId', ParseUUIDPipe) s: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: StudentDocumentReviewDto,
  ) {
    return this.documentsService.review(d, s, r.user.sub, id, b, true);
  }
}
