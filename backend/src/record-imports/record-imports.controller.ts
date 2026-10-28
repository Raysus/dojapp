import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RecordImportsService } from './record-imports.service';
import {
  BankConfirmDto,
  BankAllocateDto,
  BankPreviewDto,
  HistoryConfirmDto,
  HistoryPreviewDto,
} from './record-imports.dto';

@Controller('dojos/:dojoId/record-imports')
@UseGuards(JwtAuthGuard)
export class RecordImportsController {
  constructor(private readonly imports: RecordImportsService) {}
  @Get('batches')
  @Header('Cache-Control', 'no-store')
  batches(@Param('dojoId') dojo: string, @Req() req: AuthenticatedRequest) {
    return this.imports.batches(dojo, req.user.sub);
  }
  @Post('history/preview')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  history(
    @Param('dojoId') dojo: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: HistoryPreviewDto,
  ) {
    return this.imports.previewHistory(dojo, req.user.sub, dto);
  }
  @Post('history/confirm')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  confirmHistory(
    @Param('dojoId') dojo: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: HistoryConfirmDto,
  ) {
    return this.imports.confirmHistory(dojo, req.user.sub, dto);
  }
  @Post('bank/preview')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  bank(
    @Param('dojoId') dojo: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: BankPreviewDto,
  ) {
    return this.imports.previewBank(dojo, req.user.sub, dto);
  }
  @Post('bank/allocate')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  allocateBank(
    @Param('dojoId') dojo: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: BankAllocateDto,
  ) {
    return this.imports.confirmAllocatedBank(dojo, req.user.sub, dto);
  }
  @Post('bank/confirm')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  confirmBank(
    @Param('dojoId') dojo: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: BankConfirmDto,
  ) {
    return this.imports.confirmBank(dojo, req.user.sub, dto);
  }
}
