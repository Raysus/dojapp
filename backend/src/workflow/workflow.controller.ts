import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsObject, IsOptional, IsUUID } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedRequest } from '../auth/authenticated-request';
import { WorkflowService } from './workflow.service';
class PreferenceDto {
  @IsObject() payload!: Record<string, unknown>;
  @IsOptional() @IsUUID() expectedVersion?: string | null;
}
@Controller('workflow')
@UseGuards(JwtAuthGuard)
export class WorkflowController {
  constructor(private readonly service: WorkflowService) {}
  @Get('search') @Header('Cache-Control', 'no-store') search(
    @Req() req: AuthenticatedRequest,
    @Query('q') q: string,
  ) {
    return this.service.search(req.user.sub, q);
  }
  @Get('preferences/:scope/:kind') @Header('Cache-Control', 'no-store') read(
    @Req() req: AuthenticatedRequest,
    @Param('scope') scope: string,
    @Param('kind') kind: string,
  ) {
    return this.service.read(req.user.sub, scope, kind);
  }
  @Put('preferences/:scope/:kind') save(
    @Req() req: AuthenticatedRequest,
    @Param('scope') scope: string,
    @Param('kind') kind: string,
    @Body() body: PreferenceDto,
  ) {
    return this.service.save(
      req.user.sub,
      scope,
      kind,
      body.payload,
      body.expectedVersion ?? null,
    );
  }
}
