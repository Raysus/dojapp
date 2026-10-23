import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Public } from './decorators/public.decorator';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { MfaService } from './mfa.service';
import { PasswordTokensService } from './password-tokens.service';

class MfaCodeDto {
  @IsString()
  @MinLength(6)
  @MaxLength(20)
  code!: string;
}

class MfaLoginDto extends MfaCodeDto {
  @IsString()
  @MinLength(20)
  @MaxLength(1000)
  mfa_token!: string;
}

class MfaDisableDto extends MfaCodeDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;
}

type AuthedRequest = { user: { sub: string } };

class ForgotPasswordDto {
  @IsEmail()
  email!: string;
}

class PasswordTokenDto {
  @IsString()
  @MinLength(20)
  @MaxLength(200)
  token!: string;
}

class ResetPasswordDto extends PasswordTokenDto {
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;
}

class RefreshDto {
  @IsString()
  @MinLength(10)
  refresh_token!: string;
}

class LogoutDto {
  @IsOptional()
  @IsString()
  refresh_token?: string;
}

@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    private passwordTokens: PasswordTokensService,
    private mfa: MfaService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(200)
  @Post('password/forgot')
  forgotPassword(@Body() body: ForgotPasswordDto) {
    return this.passwordTokens.requestReset(body.email);
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(200)
  @Post('password/check')
  checkPasswordToken(@Body() body: PasswordTokenDto) {
    return this.passwordTokens.inspect(body.token);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('password/reset')
  resetPassword(@Body() body: ResetPasswordDto) {
    return this.passwordTokens.consume(body.token, body.password);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('email/verify')
  verifyEmail(@Body() body: PasswordTokenDto) {
    return this.passwordTokens.verifyEmail(body.token);
  }

  @Throttle({ default: { limit: 3, ttl: 60 * 60 * 1000 } })
  @HttpCode(200)
  @Post('email/resend')
  resendVerification(@Req() req: AuthedRequest) {
    return this.passwordTokens.resendVerification(req.user.sub);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('login')
  login(@Body() body: LoginDto) {
    return this.authService.login(body.email, body.password);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('login/mfa')
  loginWithMfa(@Body() body: MfaLoginDto) {
    return this.authService.loginWithMfa(body.mfa_token, body.code);
  }

  @Get('mfa')
  mfaStatus(@Req() req: AuthedRequest) {
    return this.mfa.status(req.user.sub);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('mfa/setup')
  mfaSetup(@Req() req: AuthedRequest) {
    return this.mfa.setup(req.user.sub);
  }

  /** Other sessions were opened without the second factor, so they are closed here. */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('mfa/enable')
  async mfaEnable(@Req() req: AuthedRequest, @Body() body: MfaCodeDto) {
    const { recoveryCodes } = await this.mfa.enable(req.user.sub, body.code);
    await this.authService.logout(undefined, req.user.sub);
    const tokens = await this.authService.issueTokensForUser(req.user.sub);
    return { recoveryCodes, ...tokens };
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('mfa/disable')
  mfaDisable(@Req() req: AuthedRequest, @Body() body: MfaDisableDto) {
    return this.mfa.disable(req.user.sub, body.password, body.code);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('mfa/recovery-codes')
  mfaRecoveryCodes(@Req() req: AuthedRequest, @Body() body: MfaCodeDto) {
    return this.mfa.regenerateRecoveryCodes(req.user.sub, body.code);
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(200)
  @Post('refresh')
  refresh(@Body() body: RefreshDto) {
    return this.authService.refresh(body.refresh_token);
  }

  @Public()
  @HttpCode(200)
  @Post('logout')
  logout(@Body() body: LogoutDto, @Req() req: { user?: { sub?: string } }) {
    return this.authService.logout(body?.refresh_token, req.user?.sub);
  }
}
