import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UpdateAvatarDto, UpdateProfileDto } from './dto/update-profile.dto';
import { UsersService } from './users.service';

/** Keep in sync with frontend LEGAL.processorAgreementVersion */
export const PROCESSOR_AGREEMENT_VERSION = '2026-09-30';

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  getMe(@Req() req: AuthenticatedRequest) {
    return this.usersService.getMe(req.user.sub);
  }

  @Patch('me')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  updateMe(@Req() req: AuthenticatedRequest, @Body() dto: UpdateProfileDto) {
    return this.usersService.updateMe(req.user.sub, dto);
  }

  @Get('me/avatar')
  getAvatar(@Req() req: AuthenticatedRequest) {
    return this.usersService.getAvatar(req.user.sub);
  }

  @Put('me/avatar')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  setAvatar(@Req() req: AuthenticatedRequest, @Body() dto: UpdateAvatarDto) {
    return this.usersService.setAvatar(req.user.sub, dto.dataUrl);
  }

  @Delete('me/avatar')
  removeAvatar(@Req() req: AuthenticatedRequest) {
    return this.usersService.removeAvatar(req.user.sub);
  }

  @Post('me/password')
  changePassword(
    @Req() req: AuthenticatedRequest,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.usersService.changePassword(req.user.sub, dto);
  }

  @Post('me/logout-others')
  logoutOtherSessions(@Req() req: AuthenticatedRequest) {
    return this.usersService.logoutOtherSessions(req.user.sub);
  }

  @Get('me/export')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  exportMyData(@Req() req: AuthenticatedRequest) {
    return this.usersService.exportMyData(req.user.sub);
  }

  @Post('me/processor-agreement')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  acceptProcessorAgreement(@Req() req: AuthenticatedRequest) {
    return this.usersService.acceptProcessorAgreement(
      req.user.sub,
      PROCESSOR_AGREEMENT_VERSION,
    );
  }
}
