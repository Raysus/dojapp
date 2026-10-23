import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module';
import { PrismaModule } from '../prisma/prisma.module';
import { GradeRulesController } from './grade-rules.controller';
import { GradeRulesService } from './grade-rules.service';

@Module({
  imports: [PrismaModule, AuthorizationModule],
  controllers: [GradeRulesController],
  providers: [GradeRulesService],
  exports: [GradeRulesService],
})
export class GradeRulesModule {}
