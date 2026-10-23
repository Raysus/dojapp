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
import { Public } from '../auth/decorators/public.decorator';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { EnrollmentTokenDto } from '../enrollment/enrollment.dto';
import { ManagementService } from './management.service';
import {
  EnrollmentExtrasService,
  DOCUMENT_SIZE,
} from './enrollment-extras.service';
import { BroadcastService } from './broadcast.service';
import { CalendarSubscriptionsService } from './calendar-subscriptions.service';
import {
  BudgetDto,
  CycleDto,
  CycleReviewDto,
  DocumentReviewDto,
  DocumentUploadDto,
  LoanDto,
  ReturnDto,
  StockDto,
  TrialBookingDto,
  BroadcastDto,
  NoticePreferenceDto,
} from './management.dto';
const download = (
  response: Response,
  file: { mime: string; name: string; bytes: Uint8Array },
) => {
  response.set({
    'Content-Type': file.mime,
    'Content-Disposition': `attachment; filename="documento"; filename*=UTF-8''${encodeURIComponent(file.name).replace(/'/g, '%27')}`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "sandbox; default-src 'none'",
  });
  response.send(Buffer.from(file.bytes));
};
@Controller('dojos/:dojoId/management')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
@DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
export class ManagementController {
  constructor(private readonly service: ManagementService) {}
  @Get('cycles') @Header('Cache-Control', 'no-store') cycles(
    @Param('dojoId') d: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.service.cycles(d, r.user.sub);
  }
  @Post('cycles') createCycle(
    @Param('dojoId') d: string,
    @Req() r: AuthenticatedRequest,
    @Body() b: CycleDto,
  ) {
    return this.service.createCycle(d, r.user.sub, b);
  }
  @Post('cycles/:id/apply') apply(
    @Param('dojoId') d: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.service.applyCycle(d, r.user.sub, id);
  }
  @Post('cycles/:id/archive') archive(
    @Param('dojoId') d: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.service.archiveCycle(d, r.user.sub, id);
  }
  @Post('cycle-sessions/:id/review') review(
    @Param('dojoId') d: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
    @Body() b: CycleReviewDto,
  ) {
    return this.service.reviewSession(d, r.user.sub, id, b);
  }
  @Get('inventory') @Header('Cache-Control', 'no-store') inventory(
    @Param('dojoId') d: string,
    @Req() r: AuthenticatedRequest,
    @Query('focus') focus?: string,
  ) {
    return this.service.inventory(d, r.user.sub, focus);
  }
  @Get('inventory/:id') @Header('Cache-Control', 'no-store') item(
    @Param('dojoId') d: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.service.itemDetail(d, r.user.sub, id);
  }
  @Post('inventory') stock(
    @Param('dojoId') d: string,
    @Req() r: AuthenticatedRequest,
    @Body() b: StockDto,
  ) {
    return this.service.saveStock(d, r.user.sub, b);
  }
  @Put('inventory/:id') updateStock(
    @Param('dojoId') d: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
    @Body() b: StockDto,
  ) {
    return this.service.saveStock(d, r.user.sub, b, id);
  }
  @Post('inventory/:id/loans') loan(
    @Param('dojoId') d: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
    @Body() b: LoanDto,
  ) {
    return this.service.loan(d, r.user.sub, id, b);
  }
  @Post('inventory/:id/archive') archiveStock(
    @Param('dojoId') d: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.service.archiveStock(d, r.user.sub, id);
  }
  @Post('loans/:id/return') returned(
    @Param('dojoId') d: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
    @Body() b: ReturnDto,
  ) {
    return this.service.returnLoan(d, r.user.sub, id, b);
  }
  @Get('budgets') @Header('Cache-Control', 'no-store') budgets(
    @Param('dojoId') d: string,
    @Req() r: AuthenticatedRequest,
    @Query('month') month: string,
  ) {
    return this.service.budgets(d, r.user.sub, month ?? '');
  }
  @Put('budgets') @DojoRoles(DojoRole.PROFESSOR) budget(
    @Param('dojoId') d: string,
    @Req() r: AuthenticatedRequest,
    @Body() b: BudgetDto,
  ) {
    return this.service.saveBudget(d, r.user.sub, b);
  }
}
@Controller('dojos/:dojoId/enrollments/:enrollmentId')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
@DojoRoles(DojoRole.PROFESSOR)
export class EnrollmentExtrasController {
  constructor(private readonly service: EnrollmentExtrasService) {}
  @Get('documents') @Header('Cache-Control', 'no-store') documents(
    @Param('dojoId') d: string,
    @Param('enrollmentId') e: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.service.staffDocuments(d, r.user.sub, e);
  }
  @Get('documents/:id/download') async download(
    @Param('dojoId') d: string,
    @Param('enrollmentId') e: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
    @Res() response: Response,
  ) {
    download(response, await this.service.staffDownload(d, r.user.sub, e, id));
  }
  @Post('documents/:id/review') review(
    @Param('dojoId') d: string,
    @Param('enrollmentId') e: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
    @Body() b: DocumentReviewDto,
  ) {
    return this.service.reviewDocument(d, r.user.sub, e, id, b);
  }
  @Get('trial-availability') @Header('Cache-Control', 'no-store') availability(
    @Param('dojoId') d: string,
    @Param('enrollmentId') e: string,
    @Req() r: AuthenticatedRequest,
    @Query('date') date: string,
  ) {
    return this.service.availability(d, r.user.sub, e, date ?? '');
  }
  @Post('trial') reserve(
    @Param('dojoId') d: string,
    @Param('enrollmentId') e: string,
    @Req() r: AuthenticatedRequest,
    @Body() b: TrialBookingDto,
  ) {
    return this.service.reserve(d, r.user.sub, e, b);
  }
  @Post('trial/cancel') cancel(
    @Param('dojoId') d: string,
    @Param('enrollmentId') e: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.service.cancel(d, r.user.sub, e);
  }
}
@Controller('public/enrollments/documents')
export class PublicDocumentsController {
  constructor(private readonly service: EnrollmentExtrasService) {}
  @Public()
  @Post('list')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  list(@Body() b: EnrollmentTokenDto) {
    return this.service.publicDocuments(b.token);
  }
  @Public()
  @Post()
  @Throttle({ default: { limit: 10, ttl: 3600000 } })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: DOCUMENT_SIZE, files: 1, fields: 3, fieldSize: 1000 },
    }),
  )
  upload(
    @Body() b: DocumentUploadDto,
    @UploadedFile()
    file: { buffer: Buffer; originalname: string; size: number },
  ) {
    return this.service.upload(b.token, file, b);
  }
  @Public()
  @Post(':id/withdraw')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  withdraw(@Param('id') id: string, @Body() b: EnrollmentTokenDto) {
    return this.service.withdraw(b.token, id);
  }
  @Public()
  @Post(':id/download')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  async download(
    @Param('id') id: string,
    @Body() b: EnrollmentTokenDto,
    @Res() response: Response,
  ) {
    download(response, await this.service.publicDownload(b.token, id));
  }
}
@Controller('dojos/:dojoId/operations')
@UseGuards(JwtAuthGuard)
export class BroadcastController {
  constructor(private readonly service: BroadcastService) {}
  @Get('notice-preferences') @Header('Cache-Control', 'no-store') preference(
    @Param('dojoId') d: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.service.preference(d, r.user.sub);
  }
  @Put('notice-preferences') preferenceSave(
    @Param('dojoId') d: string,
    @Req() r: AuthenticatedRequest,
    @Body() b: NoticePreferenceDto,
  ) {
    return this.service.savePreference(d, r.user.sub, b);
  }
  @Get('announcements/:id/delivery')
  @UseGuards(DojoRoleGuard)
  @DojoRoles(DojoRole.PROFESSOR)
  @Header('Cache-Control', 'no-store')
  report(
    @Param('dojoId') d: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.service.report(d, r.user.sub, id);
  }
  @Post('announcements/:id/delivery')
  @UseGuards(DojoRoleGuard)
  @DojoRoles(DojoRole.PROFESSOR)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  queue(
    @Param('dojoId') d: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
    @Body() b: BroadcastDto,
  ) {
    return this.service.queue(d, r.user.sub, id, b);
  }
}
@Controller('calendar-subscriptions')
@UseGuards(JwtAuthGuard)
export class CalendarSubscriptionsController {
  constructor(private readonly service: CalendarSubscriptionsService) {}
  @Get() @Header('Cache-Control', 'no-store') list(
    @Req() r: AuthenticatedRequest,
  ) {
    return this.service.list(r.user.sub);
  }
  @Post() @Throttle({ default: { limit: 5, ttl: 60000 } }) create(
    @Req() r: AuthenticatedRequest,
  ) {
    return this.service.create(r.user.sub);
  }
  @Post(':id/revoke') revoke(
    @Req() r: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return this.service.revoke(r.user.sub, id);
  }
}
@Controller('public')
export class CalendarFeedController {
  constructor(private readonly service: CalendarSubscriptionsService) {}
  @Public()
  @Get('calendar.ics')
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  async feed(@Query('token') token: string, @Res() response: Response) {
    response.set({
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'Content-Type': 'text/calendar; charset=utf-8',
    });
    response.send(await this.service.feed(token ?? ''));
  }
}
