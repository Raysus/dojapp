import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { DojoRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from './finance.catalog';
import { FinanceService } from './finance.service';
import {
  CreateLedgerDto,
  ListLedgerQueryDto,
  UpdateLedgerDto,
} from './dto/ledger.dto';

@Controller('dojos/:dojoId/finance')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Get()
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  summary(
    @Param('dojoId') dojoId: string,
    @Query() query: ListLedgerQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.finance.summary(dojoId, req.user.sub, query);
  }

  @Get('catalog')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  catalog() {
    return { income: INCOME_CATEGORIES, expense: EXPENSE_CATEGORIES };
  }

  @Get('forecast')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  @Header('Cache-Control', 'private, no-store')
  forecast(
    @Param('dojoId') dojoId: string,
    @Query() query: ListLedgerQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.finance.forecast(dojoId, req.user.sub, query.scope ?? 'dojo');
  }

  @Get('entries')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  list(
    @Param('dojoId') dojoId: string,
    @Query() query: ListLedgerQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.finance.list(dojoId, req.user.sub, query);
  }

  @Post('entries')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  create(
    @Param('dojoId') dojoId: string,
    @Body() dto: CreateLedgerDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.finance.create(dojoId, req.user.sub, dto);
  }

  @Patch('entries/:entryId')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  update(
    @Param('dojoId') dojoId: string,
    @Param('entryId') entryId: string,
    @Body() dto: UpdateLedgerDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.finance.update(dojoId, entryId, req.user.sub, dto);
  }

  @Delete('entries/:entryId')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  remove(
    @Param('dojoId') dojoId: string,
    @Param('entryId') entryId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.finance.remove(dojoId, entryId, req.user.sub);
  }
}
