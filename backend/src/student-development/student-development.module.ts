import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { GradeRulesModule } from '../grade-rules/grade-rules.module';
import { StudentDevelopmentController } from './student-development.controller';
import { StudentDevelopmentService } from './student-development.service';
@Module({
  imports: [PrismaModule, AuthorizationModule, GradeRulesModule],
  controllers: [StudentDevelopmentController],
  providers: [StudentDevelopmentService],
})
export class StudentDevelopmentModule {}
