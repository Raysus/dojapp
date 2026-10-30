import { FamilyAccessService } from './family-access.service';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthorizationController } from './authorization.controller';
import { AuthorizationService } from './authorization.service';
import { PermissionsService } from './permissions.service';
import { ScopedAccessService } from './scoped-access.service';
import {
  ScopedAccessAdminController,
  ScopedAccessUserController,
} from './scoped-access.controller';

@Module({
  imports: [PrismaModule],
  controllers: [
    AuthorizationController,
    ScopedAccessAdminController,
    ScopedAccessUserController,
  ],
  providers: [
    PermissionsService,
    AuthorizationService,
    FamilyAccessService,
    ScopedAccessService,
  ],
  exports: [
    PermissionsService,
    AuthorizationService,
    FamilyAccessService,
    ScopedAccessService,
  ],
})
export class AuthorizationModule {}
