import { DelegatedManagementModule } from './delegated-management/delegated-management.module';
import { RequestAuditModule } from './request-audit/request-audit.module';
import { WorkflowModule } from './workflow/workflow.module';
import { SchoolDayModule } from './school-day/school-day.module';
import { SchoolRecordsModule } from './school-records/school-records.module';
import { SchoolFunctionsModule } from './school-functions/school-functions.module';
import { RecordImportsModule } from './record-imports/record-imports.module';
import { SchoolManagementModule } from './school-management/school-management.module';
import { StudentDevelopmentModule } from './student-development/student-development.module';
import { SchoolOperationsModule } from './school-operations/school-operations.module';
import { FamilyOperationsModule } from './family-operations/family-operations.module';
import { EnrollmentModule } from './enrollment/enrollment.module';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module';
import { HealthModule } from './health/health.module';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { DojosModule } from './dojos/dojos.module';
import { StudentsModule } from './students/students.module';
import { ContentsModule } from './contents/contents.module';
import { AuthorizationModule } from './authorization/authorization.module';
import { APP_GUARD } from '@nestjs/core';
import { RolesGuard } from './authorization/guards/roles.guard';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { AttendanceModule } from './attendance/attendance.module';
import { MetricsModule } from './metrics/metrics.module';
import { AdminModule } from './admin/admin.module';
import { OikkaAffiliationsModule } from './oikka-affiliations/oikka-affiliations.module';
import { ExamCallsModule } from './exam-calls/exam-calls.module';
import { CatalogModule } from './catalog/catalog.module';
import { ShopModule } from './shop/shop.module';
import { BillingModule } from './billing/billing.module';
import { FinanceModule } from './finance/finance.module';
import { EventsModule } from './events/events.module';
import { PrivacyModule } from './privacy/privacy.module';
import { ConsentsModule } from './consents/consents.module';
import { MailModule } from './mail/mail.module';
import { PushModule } from './push/push.module';
import { ScheduleModule } from './schedule/schedule.module';
import { ProfilesModule } from './profiles/profiles.module';
import { FollowUpsModule } from './follow-ups/follow-ups.module';
import { GradeRulesModule } from './grade-rules/grade-rules.module';
import { TournamentsModule } from './tournaments/tournaments.module';
import { BudoModule } from './budo/budo.module';
import { GuardiansModule } from './guardians/guardians.module';
import { LessonPlansModule } from './lesson-plans/lesson-plans.module';
import { FeesModule } from './fees/fees.module';
import { FeePaymentsModule } from './fee-payments/fee-payments.module';
import { SignupModule } from './signup/signup.module';
import { TeamModule } from './team/team.module';
import { DemoModule } from './demo/demo.module';
import { SchoolPageModule } from './school-page/school-page.module';
import { DemoReadOnlyGuard } from './demo/demo-read-only.guard';
import { ErrorLogModule } from './error-log/error-log.module';
import { AuditModule } from './audit/audit.module';
import { RedisThrottleStorage } from './common/redis-throttle.storage';

const redisUrl = process.env.REDIS_URL;
if (process.env.NODE_ENV === 'production' && !redisUrl) {
  throw new Error('REDIS_URL must be configured in production');
}

const redisStorage = redisUrl ? new RedisThrottleStorage(redisUrl) : null;

@Module({
  imports: [
    WorkflowModule,
    SchoolDayModule,
    RequestAuditModule,
    DelegatedManagementModule,
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: process.env.NODE_ENV === 'test',
    }),
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'default', ttl: 60_000, limit: 120 }],
      ...(redisUrl ? { storage: redisStorage! } : {}),
    }),
    PrismaModule,
    MailModule,
    ErrorLogModule,
    AuditModule,
    HealthModule,
    UsersModule,
    AuthModule,
    DojosModule,
    StudentsModule,
    ContentsModule,
    AuthorizationModule,
    AttendanceModule,
    MetricsModule,
    AdminModule,
    OikkaAffiliationsModule,
    ExamCallsModule,
    CatalogModule,
    ShopModule,
    BillingModule,
    FinanceModule,
    EventsModule,
    PrivacyModule,
    ConsentsModule,
    PushModule,
    ScheduleModule,
    ProfilesModule,
    FollowUpsModule,
    GradeRulesModule,
    TournamentsModule,
    BudoModule,
    GuardiansModule,
    LessonPlansModule,
    FeesModule,
    FeePaymentsModule,
    SignupModule,
    TeamModule,
    DemoModule,
    SchoolPageModule,
    EnrollmentModule,
    FamilyOperationsModule,
    SchoolOperationsModule,
    SchoolRecordsModule,
    SchoolFunctionsModule,
    RecordImportsModule,
    SchoolManagementModule,
    StudentDevelopmentModule,
  ],
  providers: [
    ...(redisStorage
      ? [{ provide: RedisThrottleStorage, useValue: redisStorage }]
      : []),
    // IMPORTANT: JwtAuthGuard must run BEFORE RolesGuard so req.user exists.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: DemoReadOnlyGuard },
  ],
})
export class AppModule {}
