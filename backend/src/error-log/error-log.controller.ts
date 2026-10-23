import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import type { Request } from 'express';
import { Public } from '../auth/decorators/public.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Roles } from '../authorization/decorators/roles.decorator';
import { RolesGuard } from '../authorization/guards/roles.guard';
import { ClientErrorDto } from './client-error.dto';
import { ErrorLogService } from './error-log.service';

@Controller('errors')
export class ErrorLogController {
  constructor(private readonly errors: ErrorLogService) {}

  @Public()
  @Post('client')
  @HttpCode(204)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async client(@Body() dto: ClientErrorDto, @Req() req: Request) {
    await this.errors.record({
      source: 'web',
      message: dto.message,
      stack: dto.stack,
      path: dto.path,
      release: dto.release,
      userAgent: req.headers['user-agent'] ?? null,
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @Get()
  list(@Query('all') all?: string) {
    return this.errors.list(all === '1');
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @Post(':id/resolve')
  resolve(@Param('id', ParseUUIDPipe) id: string) {
    return this.errors.resolve(id);
  }
}
