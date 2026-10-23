import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module';
import { PrismaModule } from '../prisma/prisma.module';
import {
  DojoSchoolPageController,
  PublicSchoolPageController,
} from './school-page.controller';
import { SchoolPageService } from './school-page.service';

@Module({
  imports: [PrismaModule, AuthorizationModule],
  controllers: [PublicSchoolPageController, DojoSchoolPageController],
  providers: [SchoolPageService],
})
export class SchoolPageModule {}
