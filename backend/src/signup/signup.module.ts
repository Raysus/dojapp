import { SchoolSetupController } from './school-setup.controller';
import { SchoolSetupService } from './school-setup.service';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { BillingModule } from '../billing/billing.module';
import { MailModule } from '../mail/mail.module';
import { PrismaModule } from '../prisma/prisma.module';
import { DojoSetupController, SignupController } from './signup.controller';
import { SignupService } from './signup.service';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    AuthorizationModule,
    BillingModule,
    MailModule,
  ],
  controllers: [SignupController, DojoSetupController, SchoolSetupController],
  providers: [SignupService, SchoolSetupService],
})
export class SignupModule {}
