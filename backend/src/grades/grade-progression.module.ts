import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { GradeProgressionService } from './grade-progression.service';

@Module({
  imports: [PrismaModule],
  providers: [GradeProgressionService],
  exports: [GradeProgressionService],
})
export class GradeProgressionModule {}
