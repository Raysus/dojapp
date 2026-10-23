import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module';
import { PrismaModule } from '../prisma/prisma.module';
import { DojoFeesController, StudentFeesController } from './fees.controller';
import { FeesService } from './fees.service';

@Module({
  imports: [PrismaModule, AuthorizationModule],
  controllers: [DojoFeesController, StudentFeesController],
  providers: [FeesService],
  exports: [FeesService],
})
export class FeesModule {}
