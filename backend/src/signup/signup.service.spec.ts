import { matching } from '../../test/matchers';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DojoRole, UserRole } from '@prisma/client';
import { AuthService } from '../auth/auth.service';
import { PasswordTokensService } from '../auth/password-tokens.service';
import { BillingService } from '../billing/billing.service';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { PROCESSOR_AGREEMENT_VERSION } from '../users/users.controller';
import { SignupService, TERMS_VERSION } from './signup.service';

describe('SignupService', () => {
  let service: SignupService;
  const tx = {
    user: { create: jest.fn(), update: jest.fn() },
    dojo: { create: jest.fn() },
    dojoMembership: { create: jest.fn() },
  };
  const prisma = {
    user: { findUnique: jest.fn() },
    dojo: { findFirst: jest.fn(), findUnique: jest.fn() },
    style: { findUnique: jest.fn(), findMany: jest.fn() },
    billingPlan: { findUnique: jest.fn() },
    classSlot: { count: jest.fn() },
    feePlan: { count: jest.fn() },
    dojoMembership: { count: jest.fn() },
    dojoPaymentAccount: { count: jest.fn() },
    $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
  };
  const auth = { issueTokensForUser: jest.fn() };
  const billing = { ensureDefaultSubscription: jest.fn() };
  const mail = { send: jest.fn() };
  const passwordTokens = {
    issueVerify: jest.fn(),
    verifyLinkFor: (raw: string) =>
      `https://dojirapp.cl/verificar-correo?token=${raw}`,
  };

  const dto = {
    name: 'Paola Riquelme',
    email: ' Paola@Correo.CL ',
    password: 'segura123',
    dojoName: 'Kaizen  Ñuñoa',
    styleId: '5a0e6c1e-8a5b-4c1b-9d55-0c2f6e1b1a11',
    acceptTerms: true,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.dojo.findFirst.mockResolvedValue(null);
    prisma.dojo.findUnique.mockResolvedValue(null);
    prisma.style.findUnique.mockResolvedValue({ id: dto.styleId });
    prisma.billingPlan.findUnique.mockResolvedValue(null);
    tx.user.create.mockResolvedValue({ id: 'user-1' });
    tx.dojo.create.mockResolvedValue({ id: 'dojo-1' });
    auth.issueTokensForUser.mockResolvedValue({
      access_token: 'a',
      refresh_token: 'r',
    });
    mail.send.mockResolvedValue(true);
    passwordTokens.issueVerify.mockResolvedValue('raw-verify');
    delete process.env.MP_CLIENT_ID;
    delete process.env.MP_CLIENT_SECRET;
    const module = await Test.createTestingModule({
      providers: [
        SignupService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuthService, useValue: auth },
        { provide: BillingService, useValue: billing },
        { provide: MailService, useValue: mail },
        { provide: PasswordTokensService, useValue: passwordTokens },
      ],
    }).compile();
    service = module.get(SignupService);
  });

  it('creates the sensei and the school on the free plan, and signs them in', async () => {
    const result = await service.signup(dto);

    const user = (
      tx.user.create.mock.calls as unknown as Array<[unknown]>
    )[0][0] as {
      data: Record<string, unknown>;
    };
    expect(user.data).toMatchObject({
      email: 'paola@correo.cl',
      name: 'Paola Riquelme',
      role: UserRole.PROFESSOR,
      termsVersion: TERMS_VERSION,
      processorAgreementVersion: PROCESSOR_AGREEMENT_VERSION,
    });
    expect(user.data.password).not.toBe('segura123');
    expect(tx.dojo.create).toHaveBeenCalledWith({
      data: {
        name: 'Kaizen Ñuñoa',
        slug: 'kaizen-nunoa',
        styleId: dto.styleId,
      },
      select: { id: true },
    });
    expect(tx.dojoMembership.create).toHaveBeenCalledWith({
      data: { userId: 'user-1', dojoId: 'dojo-1', role: DojoRole.PROFESSOR },
    });
    expect(billing.ensureDefaultSubscription).toHaveBeenCalledWith('dojo-1');
    expect(passwordTokens.issueVerify).toHaveBeenCalledWith('user-1');
    expect(mail.send).toHaveBeenCalledWith(
      matching.objectContaining({
        to: 'paola@correo.cl',
        text: matching.stringContaining('/verificar-correo?token=raw-verify'),
      }),
    );
    expect(result).toMatchObject({
      access_token: 'a',
      dojoId: 'dojo-1',
      next: 'setup',
    });
  });

  it('sends paid plans straight to checkout, but not quoted or free ones', async () => {
    prisma.billingPlan.findUnique.mockResolvedValueOnce({
      slug: 'escuela',
      priceCents: 20900,
      requiresQuote: false,
      active: true,
    });
    await expect(
      service.signup({ ...dto, planSlug: 'escuela' }),
    ).resolves.toMatchObject({
      next: 'checkout',
      planSlug: 'escuela',
    });

    prisma.billingPlan.findUnique.mockResolvedValueOnce({
      slug: 'organizacion',
      priceCents: 0,
      requiresQuote: true,
      active: true,
    });
    await expect(
      service.signup({ ...dto, planSlug: 'organizacion' }),
    ).resolves.toMatchObject({ next: 'setup' });
  });

  it('refuses an email that already has an account or a repeated school name', async () => {
    prisma.user.findUnique.mockResolvedValueOnce({ id: 'someone' });
    await expect(service.signup(dto)).rejects.toBeInstanceOf(ConflictException);

    prisma.dojo.findFirst.mockResolvedValueOnce({ id: 'other' });
    await expect(service.signup(dto)).rejects.toThrow('Agrégale la comuna');
    expect(tx.user.create).not.toHaveBeenCalled();
  });

  it('needs a real style', async () => {
    prisma.style.findUnique.mockResolvedValueOnce(null);
    await expect(service.signup(dto)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('reports what the school still has to set up', async () => {
    prisma.classSlot.count.mockResolvedValue(2);
    prisma.feePlan.count.mockResolvedValue(0);
    prisma.dojoMembership.count.mockResolvedValue(0);
    prisma.dojo.findUnique.mockResolvedValue({ pageEnabled: true });
    prisma.dojoPaymentAccount.count.mockResolvedValue(0);

    await expect(service.setup('dojo-1')).resolves.toEqual({
      schedule: true,
      fees: false,
      students: false,
      page: true,
      onlinePayments: null,
    });
  });

  describe('createForUser', () => {
    const school = {
      dojoName: 'Isshin  Maipú',
      styleId: dto.styleId,
      acceptTerms: true,
      planSlug: 'escuela',
    };
    const instructor = {
      email: 'sensei@correo.cl',
      name: 'Sensei',
      role: UserRole.PROFESSOR,
      dojoMemberships: [] as { dojoId: string }[],
    };

    it('opens a school for a professor who has none yet and records the acceptance', async () => {
      prisma.user.findUnique.mockResolvedValue(instructor);
      prisma.billingPlan.findUnique.mockResolvedValue({
        slug: 'escuela',
        priceCents: 20900,
        requiresQuote: false,
        active: true,
      });

      const result = await service.createForUser('user-9', school);

      expect(tx.user.update).toHaveBeenCalledWith({
        where: { id: 'user-9' },
        data: matching.objectContaining({
          termsVersion: TERMS_VERSION,
          processorAgreementVersion: PROCESSOR_AGREEMENT_VERSION,
        }),
      });
      expect(tx.dojo.create).toHaveBeenCalledWith({
        data: {
          name: 'Isshin Maipú',
          slug: 'isshin-maipu',
          styleId: dto.styleId,
        },
        select: { id: true },
      });
      expect(tx.dojoMembership.create).toHaveBeenCalledWith({
        data: { userId: 'user-9', dojoId: 'dojo-1', role: DojoRole.PROFESSOR },
      });
      expect(billing.ensureDefaultSubscription).toHaveBeenCalledWith('dojo-1');
      expect(result).toEqual({
        dojoId: 'dojo-1',
        next: 'checkout',
        planSlug: 'escuela',
      });
      expect(auth.issueTokensForUser).not.toHaveBeenCalled();
    });

    it('sends a sensei who already leads a school to talk to us for a second one', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...instructor,
        dojoMemberships: [{ dojoId: 'd0' }],
      });

      await expect(
        service.createForUser('user-9', school),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(tx.dojo.create).not.toHaveBeenCalled();
    });

    it('does not let a student account open a school', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...instructor,
        role: UserRole.STUDENT,
      });

      await expect(
        service.createForUser('user-9', school),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(tx.dojo.create).not.toHaveBeenCalled();
    });
  });
});
