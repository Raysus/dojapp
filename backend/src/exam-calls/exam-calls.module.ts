import { QuestionBankService } from './question-bank.service';
import { QuestionBankController } from './question-bank.controller';
import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module';
import { GradeProgressionModule } from '../grades/grade-progression.module';
import { PrismaModule } from '../prisma/prisma.module';
import { PushModule } from '../push/push.module';
import {
  ExamBoardController,
  AcademicExamController,
  PublicCertificatesController,
} from './exam-board.controller';
import { ExamCallsService } from './exam-calls.service';
import { ExamTheoryController } from './exam-theory.controller';
import { ExamTheoryService } from './exam-theory.service';

@Module({
  imports: [
    PrismaModule,
    AuthorizationModule,
    GradeProgressionModule,
    PushModule,
  ],
  controllers: [
    ExamBoardController,
    AcademicExamController,
    PublicCertificatesController,
    ExamTheoryController,
    QuestionBankController,
  ],
  providers: [ExamCallsService, ExamTheoryService, QuestionBankService],
  exports: [ExamCallsService],
})
export class ExamCallsModule {}
