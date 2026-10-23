import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import {
  Equals,
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Public } from '../auth/decorators/public.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Roles } from '../authorization/decorators/roles.decorator';
import { RolesGuard } from '../authorization/guards/roles.guard';
import { DEMO_ROLES, type DemoRole } from './demo.catalog';
import { DemoService } from './demo.service';

class DemoSessionDto {
  @IsIn(DEMO_ROLES)
  role!: DemoRole;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsEmail()
  @MaxLength(160)
  email!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  dojoName?: string;

  @Equals(true, { message: 'Para entrar, acepta la política de privacidad.' })
  privacyOk!: boolean;

  @IsOptional()
  @IsBoolean()
  contactOk?: boolean;
}

@Controller('demo')
export class DemoController {
  constructor(private readonly demo: DemoService) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('session')
  session(@Body() body: DemoSessionDto) {
    return this.demo.session(body.role, {
      name: body.name,
      email: body.email,
      dojoName: body.dojoName,
      contactOk: body.contactOk === true,
    });
  }
}

@Controller('admin/demo')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminDemoController {
  constructor(private readonly demo: DemoService) {}

  @Get('leads')
  listLeads() {
    return this.demo.listLeads();
  }
}
