import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Public } from './decorators/public.decorator';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { PasswordTokensService } from './password-tokens.service';

class ForgotPasswordDto {
  @IsEmail()
  email: string;
}

class PasswordTokenDto {
  @IsString()
  @MinLength(20)
  @MaxLength(200)
  token: string;
}

class ResetPasswordDto extends PasswordTokenDto {
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;
}

class RefreshDto {
  @IsString()
  @MinLength(10)
  refresh_token: string;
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
  @Post('login')
  login(@Body() body: LoginDto) {
    return this.authService.login(body.email, body.password);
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
