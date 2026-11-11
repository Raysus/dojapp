import { matching } from '../../test/matchers';
import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { UsersService } from './users.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { PasswordTokensService } from '../auth/password-tokens.service';
import { MailService } from '../mail/mail.service';
import * as bcrypt from 'bcrypt';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]).toString('base64');

describe('UsersService', () => {
  let service: UsersService;
  let prisma: {
    user: {
      update: jest.Mock;
      findUnique: jest.Mock;
      findFirst: jest.Mock;
      findUniqueOrThrow: jest.Mock;
    };
    userAvatar: { upsert: jest.Mock };
    passwordToken: { updateMany: jest.Mock };
    refreshToken: { updateMany: jest.Mock };
  };
  const mail = { send: jest.fn() };
  const passwordTokens = { resendVerification: jest.fn() };

  beforeEach(async () => {
    mail.send.mockReset().mockResolvedValue(true);
    passwordTokens.resendVerification
      .mockReset()
      .mockResolvedValue({ ok: true });
    prisma = {
      passwordToken: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      refreshToken: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      user: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          accessMode: 'INDEPENDENT',
          birthDate: new Date('1990-01-01'),
        }),
        findUnique: jest.fn(),
        findFirst: jest.fn().mockResolvedValue(null),
        update: jest.fn(({ data }) =>
          Promise.resolve({
            id: 'u1',
            email: 'a@b.cl',
            name: 'Ana',
            role: 'STUDENT',
            createdAt: new Date(),
            phone: null,
            birthDate: null,
            commune: null,
            emergencyName: null,
            emergencyPhone: null,
            ...data,
          }),
        ),
      },
      userAvatar: {
        upsert: jest.fn().mockResolvedValue({ updatedAt: new Date() }),
      },
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: AuthService,
          useValue: { issueTokensForUser: jest.fn().mockResolvedValue({}) },
        },
        { provide: PasswordTokensService, useValue: passwordTokens },
        { provide: MailService, useValue: mail },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('saves a shared student’s commune while preserving the protected date', async () => {
    const birthDate = new Date('2014-04-05');
    prisma.user.findUniqueOrThrow.mockResolvedValue({
      accessMode: 'SHARED',
      birthDate,
    });
    const result = await service.updateMe('u1', {
      birthDate: '2014-04-05',
      commune: 'Temuco',
    });
    expect(prisma.user.update).toHaveBeenCalledWith(
      matching.objectContaining({ data: { commune: 'Temuco' } }),
    );
    expect(result.user.canEditBirthDate).toBe(false);
    await expect(
      service.updateMe('u1', { birthDate: '2015-04-05' }),
    ).rejects.toThrow('contacte a la escuela');
  });

  it('saves personal data and clears empty fields', async () => {
    const result = await service.updateMe('u1', {
      phone: ' +56 9 1234 5678 ',
      commune: '',
      birthDate: '2001-04-05',
    });
    expect(
      (
        (prisma.user.update.mock.calls as unknown[][])[0][0] as {
          data: unknown;
        }
      ).data,
    ).toEqual({
      phone: '+56 9 1234 5678',
      commune: null,
      birthDate: new Date('2001-04-05T00:00:00Z'),
    });
    expect(result.user.profile.birthDate).toBe('2001-04-05');
  });

  describe('changing the email', () => {
    beforeEach(async () => {
      prisma.user.findUnique.mockResolvedValue({
        email: 'ana@correo.cl',
        name: 'Ana',
        password: await bcrypt.hash('secreta1', 4),
      });
    });

    it('asks for the current password', async () => {
      await expect(
        service.updateMe('u1', { email: 'otra@correo.cl' }),
      ).rejects.toThrow('contraseña actual');
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('refuses a wrong password before revealing whether the new email is taken', async () => {
      prisma.user.findFirst.mockResolvedValue({ id: 'u2' });
      await expect(
        service.updateMe('u1', {
          email: 'otra@correo.cl',
          currentPassword: 'mala',
        }),
      ).rejects.toThrow('no es correcta');
      expect(prisma.user.findFirst).not.toHaveBeenCalled();
    });

    it('signs out other devices, warns the old address and confirms the new one', async () => {
      await service.updateMe('u1', {
        email: 'Otra@Correo.cl',
        currentPassword: 'secreta1',
      });
      expect(
        (
          (prisma.user.update.mock.calls as unknown[][])[0][0] as {
            data: unknown;
          }
        ).data,
      ).toMatchObject({
        email: 'otra@correo.cl',
        emailVerifiedAt: null,
      });
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith(
        matching.objectContaining({ where: { userId: 'u1', revokedAt: null } }),
      );
      expect(mail.send).toHaveBeenCalledWith(
        matching.objectContaining({
          to: 'ana@correo.cl',
          subject: 'Cambiaste tu correo en Dojirapp',
        }),
      );
      expect(passwordTokens.resendVerification).toHaveBeenCalledWith('u1');
    });

    it('does not ask for the password when the email stays the same', async () => {
      await service.updateMe('u1', {
        email: 'ana@correo.cl',
        name: 'Ana María',
      });
      expect(
        (
          (prisma.user.update.mock.calls as unknown[][])[0][0] as {
            data: unknown;
          }
        ).data,
      ).toEqual({
        name: 'Ana María',
      });
      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });
  });

  it('rejects a birth date in the future', async () => {
    await expect(
      service.updateMe('u1', { birthDate: '2999-01-01' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('stores a real image as the profile photo', async () => {
    await service.setAvatar('u1', `data:image/jpeg;base64,${JPEG}`);
    expect(prisma.userAvatar.upsert).toHaveBeenCalled();
  });

  it('rejects a file that only claims to be an image', async () => {
    const fake = Buffer.from('<svg onload=alert(1)>').toString('base64');
    await expect(
      service.setAvatar('u1', `data:image/png;base64,${fake}`),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.setAvatar('u1', `data:image/svg+xml;base64,${fake}`),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('personal agreement for supplemental school functions', () => {
  const user = {
    id: 'adult',
    role: 'GUARDIAN',
    birthDate: new Date('1980-01-01'),
    accessMode: 'INDEPENDENT',
    emailVerifiedAt: new Date(),
  };
  const db = {
    user: { findUnique: jest.fn(), update: jest.fn() },
    schoolFunctionGrant: { count: jest.fn() },
    scopedAccessGrant: { count: jest.fn() },
  };
  const service = new UsersService(
    db as unknown as PrismaService,
    {} as AuthService,
    {} as PasswordTokensService,
    {} as MailService,
  );
  beforeEach(() => {
    jest.clearAllMocks();
    db.user.findUnique.mockResolvedValue(user);
    db.schoolFunctionGrant.count.mockResolvedValue(1);
    db.scopedAccessGrant.count.mockResolvedValue(0);
    db.user.update.mockResolvedValue({
      processorAgreementVersion: '2026-09-30',
      processorAgreementAcceptedAt: new Date(),
    });
  });
  it('does not let an ordinary guardian sign a management agreement', async () => {
    db.schoolFunctionGrant.count.mockResolvedValue(0);
    await expect(
      service.acceptProcessorAgreement('adult', '2026-09-30'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.user.update).not.toHaveBeenCalled();
  });
  it('lets an adult academic-only delegate accept the agreement without changing their role', async () => {
    db.schoolFunctionGrant.count.mockResolvedValue(0);
    db.scopedAccessGrant.count.mockResolvedValue(1);
    await expect(
      service.acceptProcessorAgreement('adult', '2026-09-30'),
    ).resolves.toMatchObject({ ok: true });
    expect(db.scopedAccessGrant.count).toHaveBeenCalledWith(
      matching.objectContaining({
        where: matching.objectContaining({ userId: 'adult', revokedAt: null }),
      }),
    );
    expect(db.user.update).toHaveBeenCalledWith(
      matching.objectContaining({
        data: {
          processorAgreementVersion: '2026-09-30',
          processorAgreementAcceptedAt: matching.any(Date),
        },
      }),
    );
  });
  it('allows an assigned adult to sign personally without changing the primary role', async () => {
    await expect(
      service.acceptProcessorAgreement('adult', '2026-09-30'),
    ).resolves.toMatchObject({ ok: true });
    const call = db.user.update.mock.calls as unknown[][];
    expect(call[0][0]).toEqual({
      where: { id: 'adult' },
      data: {
        processorAgreementVersion: '2026-09-30',
        processorAgreementAcceptedAt: matching.any(Date),
      },
      select: {
        processorAgreementAcceptedAt: true,
        processorAgreementVersion: true,
      },
    });
    expect(db.schoolFunctionGrant.count).toHaveBeenCalledWith(
      matching.objectContaining({
        where: matching.objectContaining({ userId: 'adult', revokedAt: null }),
      }),
    );
  });
  it.each([
    { birthDate: new Date('2016-01-01') },
    { emailVerifiedAt: null },
    { accessMode: 'MANAGED' },
  ])(
    'rejects an ineligible account even when a grant exists: %j',
    async (patch) => {
      db.user.findUnique.mockResolvedValue({ ...user, ...patch });
      await expect(
        service.acceptProcessorAgreement('adult', '2026-09-30'),
      ).rejects.toMatchObject({ status: 403 });
      expect(db.user.update).not.toHaveBeenCalled();
    },
  );
});
