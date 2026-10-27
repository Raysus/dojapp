import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { QuestionBankService } from './question-bank.service';

class BankQuestionDto {
  @IsOptional() @IsUUID() gradeId?: string | null;
  @IsString() @MaxLength(1000) text!: string;
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(6)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  options!: string[];
  @IsInt() @Min(0) @Max(5) correctIndex!: number;
}
class BankUpdateDto extends BankQuestionDto {
  @IsUUID() expectedVersion!: string;
}
class BankVersionDto {
  @IsUUID() expectedVersion!: string;
}
class BankImportDto {
  @IsUUID() gradeId!: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => BankQuestionDto)
  questions!: BankQuestionDto[];
}
class BankSampleDto {
  @IsUUID() gradeId!: string;
  @IsInt() @Min(1) @Max(100) count!: number;
}

@Controller('dojos/:dojoId/exam-theory/question-bank')
@UseGuards(JwtAuthGuard)
export class QuestionBankController {
  constructor(private readonly bank: QuestionBankService) {}
  @Get() @Header('Cache-Control', 'no-store') list(
    @Param('dojoId') dojoId: string,
    @Req() request: AuthenticatedRequest,
    @Query('gradeId') gradeId?: string,
  ) {
    return this.bank.list(dojoId, request.user.sub, gradeId);
  }
  @Post() create(
    @Param('dojoId') dojoId: string,
    @Req() request: AuthenticatedRequest,
    @Body() body: BankQuestionDto,
  ) {
    return this.bank.create(dojoId, request.user.sub, body);
  }
  @Post('import') importCurrent(
    @Param('dojoId') dojoId: string,
    @Req() request: AuthenticatedRequest,
    @Body() body: BankImportDto,
  ) {
    return this.bank.importCurrent(
      dojoId,
      request.user.sub,
      body.gradeId,
      body.questions,
    );
  }
  @Post('sample') @Header('Cache-Control', 'no-store') sample(
    @Param('dojoId') dojoId: string,
    @Req() request: AuthenticatedRequest,
    @Body() body: BankSampleDto,
  ) {
    return this.bank.sample(dojoId, request.user.sub, body.gradeId, body.count);
  }
  @Patch(':id') update(
    @Param('dojoId') dojoId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() request: AuthenticatedRequest,
    @Body() body: BankUpdateDto,
  ) {
    return this.bank.update(dojoId, request.user.sub, id, body);
  }
  @Post(':id/archive') archive(
    @Param('dojoId') dojoId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() request: AuthenticatedRequest,
    @Body() body: BankVersionDto,
  ) {
    return this.bank.archive(
      dojoId,
      request.user.sub,
      id,
      body.expectedVersion,
    );
  }
}
