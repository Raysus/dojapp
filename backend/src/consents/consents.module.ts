import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module';
import { PrismaModule } from '../prisma/prisma.module';
import {
  DojoConsentsController,
  StudentConsentsController,
} from './consents.controller';
import { ConsentsService } from './consents.service';

@Module({
  imports: [PrismaModule, AuthorizationModule],
  controllers: [DojoConsentsController, StudentConsentsController],
  providers: [ConsentsService],
  exports: [ConsentsService],
})
export class ConsentsModule {}
