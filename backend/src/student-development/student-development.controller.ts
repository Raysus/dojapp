import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { StudentDevelopmentService } from './student-development.service';
import {
  GoalDto,
  GoalReviewDto,
  PickupDto,
  ReadinessDto,
  VoidCollectionDto,
} from './student-development.dto';
@Controller('dojos/:dojoId/students/:studentId/development')
@UseGuards(JwtAuthGuard)
export class StudentDevelopmentController {
  constructor(private readonly service: StudentDevelopmentService) {}
  @Get('pickups')
  @Header('Cache-Control', 'no-store')
  pickups(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.service.pickups(dojoId, studentId, r.user.sub);
  }
  @Post('pickups')
  addPickup(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Req() r: AuthenticatedRequest,
    @Body() dto: PickupDto,
  ) {
    return this.service.addPickup(dojoId, studentId, r.user.sub, dto);
  }
  @Post('pickups/:id/revoke')
  revoke(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.service.revokePickup(dojoId, studentId, r.user.sub, id);
  }
  @Post('pickups/:id/collect')
  collect(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.service.collect(dojoId, studentId, r.user.sub, id);
  }
  @Post('pickups/collections/:id/void')
  voidCollection(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
    @Body() dto: VoidCollectionDto,
  ) {
    return this.service.voidCollection(dojoId, studentId, r.user.sub, id, dto);
  }
  @Get('goals')
  @Header('Cache-Control', 'no-store')
  goals(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.service.goals(dojoId, studentId, r.user.sub);
  }
  @Post('goals')
  addGoal(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Req() r: AuthenticatedRequest,
    @Body() dto: GoalDto,
  ) {
    return this.service.addGoal(dojoId, studentId, r.user.sub, dto);
  }
  @Post('goals/:id/reviews')
  review(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
    @Body() dto: GoalReviewDto,
  ) {
    return this.service.reviewGoal(dojoId, studentId, r.user.sub, id, dto);
  }
  @Get('exam-readiness')
  @Header('Cache-Control', 'no-store')
  readiness(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.service.readiness(dojoId, studentId, r.user.sub);
  }
  @Post('exam-readiness')
  saveReadiness(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Req() r: AuthenticatedRequest,
    @Body() dto: ReadinessDto,
  ) {
    return this.service.saveReadiness(dojoId, studentId, r.user.sub, dto);
  }
}
