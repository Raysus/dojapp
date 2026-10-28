import { ResourcesService } from './resources.service';
import { ResourcesController } from './resources.controller';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { WorkflowService } from './workflow.service';
import { WorkflowController } from './workflow.controller';
@Module({
  imports: [PrismaModule, AuthorizationModule],
  providers: [WorkflowService, ResourcesService],
  controllers: [WorkflowController, ResourcesController],
})
export class WorkflowModule {}
