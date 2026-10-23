import { Module } from '@nestjs/common';
import { StudentsController } from './students.controller';
import { DojoStudentsController } from './dojo-students.controller';
import { StudentsService } from './students.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from 'src/auth/auth.module';
import { AuthorizationModule } from 'src/authorization/authorization.module';
import { ExamCallsModule } from '../exam-calls/exam-calls.module';
import { GradeProgressionModule } from '../grades/grade-progression.module';
import { BillingModule } from '../billing/billing.module';
import { GradeRulesModule } from '../grade-rules/grade-rules.module';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    AuthorizationModule,
    ExamCallsModule,
    GradeProgressionModule,
    BillingModule,
    GradeRulesModule,
  ],
  controllers: [StudentsController, DojoStudentsController],
  providers: [StudentsService],
  exports: [StudentsService],
})
export class StudentsModule {}
