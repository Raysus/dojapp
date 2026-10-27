import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { DojoRole } from '@prisma/client';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { SurveysService } from './surveys.service';
class SurveyOptionDto {
  @IsString() @MinLength(1) @MaxLength(150) label!: string;
}
class SurveyQuestionDto {
  @IsIn(['CHOICE', 'TEXT']) type!: 'CHOICE' | 'TEXT';
  @IsString() @MinLength(3) @MaxLength(300) title!: string;
  @IsBoolean() required!: boolean;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => SurveyOptionDto)
  options?: SurveyOptionDto[];
}
class SurveyDraftDto {
  @IsString() @MinLength(3) @MaxLength(160) title!: string;
  @IsOptional() @IsString() @MaxLength(1500) description?: string;
  @IsOptional() @Matches(/^20\d{2}-\d{2}-\d{2}$/) closesOn?: string | null;
  @IsOptional() @IsBoolean() notifyOnPublish?: boolean;
  @IsOptional() @IsInt() @IsIn([1, 2, 3, 7]) reminderDaysBefore?: number | null;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(2)
  @IsIn(['EMAIL', 'PUSH'], { each: true })
  noticeChannels?: string[];
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => SurveyQuestionDto)
  questions!: SurveyQuestionDto[];
  @IsOptional() @IsString() @MaxLength(40) expectedUpdatedAt?: string;
}
class SurveyVersionDto {
  @IsString() @MaxLength(40) expectedUpdatedAt!: string;
}
class SurveyAnswerDto {
  @IsUUID() questionId!: string;
  @IsOptional() @IsUUID() optionId?: string;
  @IsOptional() @IsString() @MaxLength(500) text?: string;
}
class SurveySubmitDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => SurveyAnswerDto)
  answers!: SurveyAnswerDto[];
}
@Controller('dojos/:dojoId/management/surveys')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class SurveysController {
  constructor(private readonly surveys: SurveysService) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  @DojoRoles(DojoRole.PROFESSOR)
  list(@Param('dojoId') dojoId: string, @Req() req: AuthenticatedRequest) {
    return this.surveys.board(dojoId, req.user.sub);
  }
  @Post() @DojoRoles(DojoRole.PROFESSOR) create(
    @Param('dojoId') dojoId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: SurveyDraftDto,
  ) {
    return this.surveys.create(dojoId, req.user.sub, body);
  }
  @Put(':id') @DojoRoles(DojoRole.PROFESSOR) update(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: SurveyDraftDto,
  ) {
    return this.surveys.update(dojoId, req.user.sub, id, body);
  }
  @Post(':id/publish') @DojoRoles(DojoRole.PROFESSOR) publish(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: SurveyVersionDto,
  ) {
    return this.surveys.transition(
      dojoId,
      req.user.sub,
      id,
      'PUBLISH',
      body.expectedUpdatedAt,
    );
  }
  @Post(':id/close') @DojoRoles(DojoRole.PROFESSOR) close(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: SurveyVersionDto,
  ) {
    return this.surveys.transition(
      dojoId,
      req.user.sub,
      id,
      'CLOSE',
      body.expectedUpdatedAt,
    );
  }
  @Post(':id/archive') @DojoRoles(DojoRole.PROFESSOR) archive(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: SurveyVersionDto,
  ) {
    return this.surveys.transition(
      dojoId,
      req.user.sub,
      id,
      'ARCHIVE',
      body.expectedUpdatedAt,
    );
  }
  @Get(':id/results')
  @Header('Cache-Control', 'no-store')
  @DojoRoles(DojoRole.PROFESSOR)
  results(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.surveys.results(dojoId, req.user.sub, id);
  }
  @Get(':id/notices')
  @Header('Cache-Control', 'no-store')
  @DojoRoles(DojoRole.PROFESSOR)
  notices(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.surveys.noticeReport(dojoId, req.user.sub, id);
  }
}
@Controller('dojos/:dojoId/family-surveys')
@UseGuards(JwtAuthGuard)
export class FamilySurveysController {
  constructor(private readonly surveys: SurveysService) {}
  @Get() @Header('Cache-Control', 'no-store') list(
    @Param('dojoId') dojoId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.surveys.available(dojoId, req.user.sub);
  }
  @Post(':id/responses')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  submit(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: SurveySubmitDto,
  ) {
    return this.surveys.submit(dojoId, req.user.sub, id, body.answers);
  }
}
