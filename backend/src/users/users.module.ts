import { Module } from '@nestjs/common';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { InstructorCredentialsService } from './instructor-credentials.service';
import {
  AdminInstructorCredentialsController,
  InstructorCredentialsController,
} from './instructor-credentials.controller';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [
    UsersController,
    InstructorCredentialsController,
    AdminInstructorCredentialsController,
  ],
  providers: [UsersService, InstructorCredentialsService],
})
export class UsersModule {}
