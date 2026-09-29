import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module';
import { GradeProgressionModule } from '../grades/grade-progression.module';
import { PrismaModule } from '../prisma/prisma.module';
import { PushModule } from '../push/push.module';
import { ExamBoardController, PublicCertificatesController } from './exam-board.controller';
import { ExamCallsService } from './exam-calls.service';

@Module({
  imports: [PrismaModule, AuthorizationModule, GradeProgressionModule, PushModule],
  controllers: [ExamBoardController, PublicCertificatesController],
  providers: [ExamCallsService],
  exports: [ExamCallsService],
})
export class ExamCallsModule {}
