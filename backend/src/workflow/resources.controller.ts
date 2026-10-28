import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedRequest } from '../auth/authenticated-request';
import { ResourcesService } from './resources.service';
import { SpaceDto, ResourcePlanDto, ResourceVersionDto } from './resources.dto';
@Controller('dojos/:dojoId/resources')
@UseGuards(JwtAuthGuard)
export class ResourcesController {
  constructor(private readonly service: ResourcesService) {}
  @Get() @Header('Cache-Control', 'no-store') view(
    @Param('dojoId', ParseUUIDPipe) dojo: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.service.view(dojo, r.user.sub);
  }
  @Post('spaces') space(
    @Param('dojoId', ParseUUIDPipe) dojo: string,
    @Req() r: AuthenticatedRequest,
    @Body() body: SpaceDto,
  ) {
    return this.service.saveSpace(dojo, r.user.sub, body);
  }
  @Patch('spaces/:id') editSpace(
    @Param('dojoId', ParseUUIDPipe) dojo: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() r: AuthenticatedRequest,
    @Body() body: SpaceDto,
  ) {
    return this.service.saveSpace(dojo, r.user.sub, body, id);
  }
  @Post('spaces/:id/archive') archiveSpace(
    @Param('dojoId', ParseUUIDPipe) dojo: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() r: AuthenticatedRequest,
    @Body() body: ResourceVersionDto,
  ) {
    return this.service.archiveSpace(dojo, r.user.sub, id, body);
  }
  @Post('plans') plan(
    @Param('dojoId', ParseUUIDPipe) dojo: string,
    @Req() r: AuthenticatedRequest,
    @Body() body: ResourcePlanDto,
  ) {
    return this.service.savePlan(dojo, r.user.sub, body);
  }
  @Patch('plans/:id') editPlan(
    @Param('dojoId', ParseUUIDPipe) dojo: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() r: AuthenticatedRequest,
    @Body() body: ResourcePlanDto,
  ) {
    return this.service.savePlan(dojo, r.user.sub, body, id);
  }
  @Post('plans/:id/withdraw') withdraw(
    @Param('dojoId', ParseUUIDPipe) dojo: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() r: AuthenticatedRequest,
    @Body() body: ResourceVersionDto,
  ) {
    return this.service.withdraw(dojo, r.user.sub, id, body);
  }
  @Post('plans/:id/announce') announce(
    @Param('dojoId', ParseUUIDPipe) dojo: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() r: AuthenticatedRequest,
    @Body() body: ResourceVersionDto,
  ) {
    return this.service.announce(dojo, r.user.sub, id, body);
  }
}
