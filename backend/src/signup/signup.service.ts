import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { DojoRole, Prisma, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { AuthService } from '../auth/auth.service';
import { PasswordTokensService } from '../auth/password-tokens.service';
import { BillingService } from '../billing/billing.service';
import { isMarketplaceEnabled } from '../billing/mercadopago.client';
import { uniqueDojoSlug } from '../common/slug';
import { MailService } from '../mail/mail.service';
import { appPublicUrl, welcomeSchoolEmail } from '../mail/mail.templates';
import { PrismaService } from '../prisma/prisma.service';
import { PROCESSOR_AGREEMENT_VERSION } from '../users/users.controller';
import { NewSchoolDto, SignupDto } from './signup.dto';

/** Bump together with LEGAL.updatedAt in the frontend when Terms or Privacy change materially. */
export const TERMS_VERSION = '2026-10-07';

@Injectable()
export class SignupService {
  private readonly logger = new Logger(SignupService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly billing: BillingService,
    private readonly mail: MailService,
    private readonly passwordTokens: PasswordTokensService,
  ) {}

  /** Styles a new school can pick: only those with grades, so students can be added right away. */
  styles() {
    return this.prisma.style.findMany({
      where: { grades: { some: {} } },
      orderBy: [{ art: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, art: true },
    });
  }

  /** Creates the sensei, their school on the free plan, and signs them in. */
  async signup(dto: SignupDto) {
    const email = dto.email.trim().toLowerCase();
    const name = dto.name.trim();
    const dojoName = dto.dojoName.trim().replace(/\s+/g, ' ');

    const existingUser = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existingUser) {
      throw new ConflictException(
        'Ese correo ya tiene una cuenta en Dojirapp. Entra con él o usa otro correo.',
      );
    }
    const style = await this.checkSchool(dojoName, dto.styleId);

    const now = new Date();
    const password = await bcrypt.hash(dto.password, 10);
    const slug = await uniqueDojoSlug(this.prisma, dojoName);

    let created: { userId: string; dojoId: string };
    try {
      created = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email,
            name,
            password,
            role: UserRole.PROFESSOR,
            termsAcceptedAt: now,
            termsVersion: TERMS_VERSION,
            processorAgreementAcceptedAt: now,
            processorAgreementVersion: PROCESSOR_AGREEMENT_VERSION,
          },
          select: { id: true },
        });
        const dojo = await tx.dojo.create({
          data: { name: dojoName, slug, styleId: style.id },
          select: { id: true },
        });
        await tx.dojoMembership.create({
          data: { userId: user.id, dojoId: dojo.id, role: DojoRole.PROFESSOR },
        });
        return { userId: user.id, dojoId: dojo.id };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Ese correo o esa escuela ya están en Dojirapp.',
        );
      }
      throw error;
    }

    const next = await this.afterCreate(
      created.dojoId,
      { id: created.userId, email, name, verified: false },
      dojoName,
      dto.planSlug,
    );
    const tokens = await this.auth.issueTokensForUser(created.userId);
    return { ...tokens, ...next };
  }

  /** A sensei who already has an account (e.g. instructor elsewhere) opens their own school. */
  async createForUser(userId: string, dto: NewSchoolDto) {
    const dojoName = dto.dojoName.trim().replace(/\s+/g, ' ');
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        email: true,
        name: true,
        role: true,
        emailVerifiedAt: true,
        dojoMemberships: {
          where: { role: DojoRole.PROFESSOR },
          select: { dojoId: true },
          take: 1,
        },
      },
    });
    if (!user || user.role !== UserRole.PROFESSOR) {
      throw new ForbiddenException(
        'Solo una cuenta de profesor puede crear una escuela.',
      );
    }
    if (user.dojoMemberships.length) {
      throw new ConflictException(
        'Ya tienes una escuela. Para abrir otra sede, escríbenos y la sumamos a tu plan.',
      );
    }
    const style = await this.checkSchool(dojoName, dto.styleId);

    const now = new Date();
    const slug = await uniqueDojoSlug(this.prisma, dojoName);
    let dojoId: string;
    try {
      dojoId = await this.prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: userId },
          data: {
            termsAcceptedAt: now,
            termsVersion: TERMS_VERSION,
            processorAgreementAcceptedAt: now,
            processorAgreementVersion: PROCESSOR_AGREEMENT_VERSION,
          },
        });
        const dojo = await tx.dojo.create({
          data: { name: dojoName, slug, styleId: style.id },
          select: { id: true },
        });
        await tx.dojoMembership.create({
          data: { userId, dojoId: dojo.id, role: DojoRole.PROFESSOR },
        });
        return dojo.id;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Ya hay una escuela con ese nombre en Dojirapp.',
        );
      }
      throw error;
    }

    return this.afterCreate(
      dojoId,
      {
        id: userId,
        email: user.email,
        name: user.name ?? '',
        verified: !!user.emailVerifiedAt,
      },
      dojoName,
      dto.planSlug,
    );
  }

  private async checkSchool(dojoName: string, styleId: string) {
    const [existingDojo, style] = await Promise.all([
      this.prisma.dojo.findFirst({
        where: { name: { equals: dojoName, mode: 'insensitive' } },
        select: { id: true },
      }),
      this.prisma.style.findUnique({
        where: { id: styleId },
        select: { id: true },
      }),
    ]);
    if (existingDojo) {
      throw new ConflictException(
        'Ya hay una escuela con ese nombre en Dojirapp. Agrégale la comuna o ciudad, por ejemplo "Kaizen Ñuñoa".',
      );
    }
    if (!style)
      throw new BadRequestException('Elige el arte marcial de la escuela.');
    return style;
  }

  /** Free plan, welcome email, and where the sensei goes next. */
  private async afterCreate(
    dojoId: string,
    user: { id: string; email: string; name: string; verified: boolean },
    schoolName: string,
    planSlug?: string,
  ) {
    await this.billing.ensureDefaultSubscription(dojoId);
    const link = user.verified
      ? `${appPublicUrl()}/dojos/${dojoId}/configuracion`
      : this.passwordTokens.verifyLinkFor(
          await this.passwordTokens.issueVerify(user.id),
        );
    void this.mail
      .send(
        welcomeSchoolEmail({
          to: user.email,
          name: user.name,
          schoolName,
          link,
          confirm: !user.verified,
        }),
      )
      .catch((err) =>
        this.logger.warn(`Welcome email failed: ${(err as Error).message}`),
      );

    const plan = planSlug
      ? await this.prisma.billingPlan.findUnique({
          where: { slug: planSlug },
          select: {
            slug: true,
            priceCents: true,
            requiresQuote: true,
            active: true,
          },
        })
      : null;
    const checkout =
      !!plan?.active && plan.priceCents > 0 && !plan.requiresQuote;
    return {
      dojoId,
      next: checkout ? ('checkout' as const) : ('setup' as const),
      planSlug: plan?.slug ?? null,
    };
  }

  /** What a new school still has to set up; drives the "puesta en marcha" checklist. */
  async setup(dojoId: string) {
    const [slots, feePlan, students, dojo, account] = await Promise.all([
      this.prisma.classSlot.count({ where: { dojoId, archivedAt: null } }),
      this.prisma.feePlan.count({ where: { dojoId, isDefault: true } }),
      this.prisma.dojoMembership.count({
        where: { dojoId, role: DojoRole.STUDENT },
      }),
      this.prisma.dojo.findUnique({
        where: { id: dojoId },
        select: { pageEnabled: true },
      }),
      this.prisma.dojoPaymentAccount.count({ where: { dojoId } }),
    ]);
    return {
      schedule: slots > 0,
      fees: feePlan > 0,
      students: students > 0,
      page: !!dojo?.pageEnabled,
      onlinePayments: isMarketplaceEnabled() ? account > 0 : null,
    };
  }
}
