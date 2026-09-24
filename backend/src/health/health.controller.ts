import {
  Controller,
  ForbiddenException,
  Get,
  Headers,
} from '@nestjs/common';
import { Public } from '../auth/decorators/public.decorator';
import { PrismaService } from '../prisma/prisma.service';

@Public()
@Controller('health')
export class HealthController {
  constructor(private prisma: PrismaService) {}

  @Get()
  ok() {
    return { status: 'ok' };
  }

  /** Requires X-Health-Token matching HEALTH_PROBE_TOKEN (injected by Caddy on mantenedor probes). */
  @Get('db')
  async db(@Headers('x-health-token') token?: string) {
    const expected = process.env.HEALTH_PROBE_TOKEN?.trim();
    if (!expected || token !== expected) {
      throw new ForbiddenException();
    }
    await this.prisma.$queryRaw`SELECT 1`;
    return { db: 'connected' };
  }
}
