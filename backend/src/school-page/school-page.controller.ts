import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { DojoRole } from '@prisma/client';
import { Public } from '../auth/decorators/public.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import {
  SchoolPageDto,
  TrialRequestDto,
  TrialStatusDto,
} from './dto/school-page.dto';
import { SchoolPageService } from './school-page.service';

@Controller('public/schools')
export class PublicSchoolPageController {
  constructor(private readonly page: SchoolPageService) {}

  @Public()
  @Get(':slug')
  view(@Param('slug') slug: string) {
    return this.page.publicView(slug);
  }

  /** Head tags for nginx SSI when someone shares /e/:slug. */
  @Public()
  @SkipThrottle()
  @Get(':slug/meta')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'public, max-age=300')
  meta(@Param('slug') slug: string) {
    return this.page.metaHtml(slug);
  }

  @Public()
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @HttpCode(200)
  @Post(':slug/trial')
  trial(@Param('slug') slug: string, @Body() dto: TrialRequestDto) {
    return this.page.requestTrial(slug, dto);
  }
}

@Controller('dojos/:dojoId')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class DojoSchoolPageController {
  constructor(private readonly page: SchoolPageService) {}

  @Get('page')
  @DojoRoles(DojoRole.PROFESSOR)
  settings(@Param('dojoId') dojoId: string) {
    return this.page.settings(dojoId);
  }

  @Put('page')
  @DojoRoles(DojoRole.PROFESSOR)
  update(@Param('dojoId') dojoId: string, @Body() dto: SchoolPageDto) {
    return this.page.updateSettings(dojoId, dto);
  }

  @Get('trials')
  @DojoRoles(DojoRole.PROFESSOR)
  trials(@Param('dojoId') dojoId: string) {
    return this.page.listTrials(dojoId);
  }

  @Patch('trials/:id')
  @DojoRoles(DojoRole.PROFESSOR)
  setStatus(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Body() dto: TrialStatusDto,
  ) {
    return this.page.updateTrial(dojoId, id, dto.status);
  }

  @Delete('trials/:id')
  @DojoRoles(DojoRole.PROFESSOR)
  remove(@Param('dojoId') dojoId: string, @Param('id') id: string) {
    return this.page.removeTrial(dojoId, id);
  }
}
