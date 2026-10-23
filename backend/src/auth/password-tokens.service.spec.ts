import { resolveAction } from '../../test/resolve-action';
import { matching } from '../../test/matchers';
import type { Prisma } from '@prisma/client';
import type { MailService } from '../mail/mail.service';
import type { PrismaService } from '../prisma/prisma.service';
import { BadRequestException } from '@nestjs/common';
import {
  hashPasswordToken,
  PasswordTokensService,
} from './password-tokens.service';

function setup(
  overrides: {
    token?: Record<string, unknown> | null;
    user?: Record<string, unknown> | null;
  } = {},
) {
  const passwordToken = {
    updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    create: jest
      .fn<Promise<unknown>, [Prisma.PasswordTokenCreateArgs]>()
      .mockResolvedValue({}),
    update: jest.fn().mockResolvedValue({}),
    findUnique: jest.fn().mockResolvedValue(overrides.token ?? null),
  };
  const prisma = {
    passwordToken,
    user: {
      findUnique: jest.fn().mockResolvedValue(overrides.user ?? null),
      update: jest
        .fn<Promise<unknown>, [Prisma.UserUpdateArgs]>()
        .mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    dojoMembership: { count: jest.fn() },
    refreshToken: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    $transaction: jest.fn((ops: Promise<unknown>[]) =>
      resolveAction(() => Promise.all(ops)),
    ),
  };
  const mail = {
    enabled: true,
    send: jest
      .fn<ReturnType<MailService['send']>, Parameters<MailService['send']>>()
      .mockResolvedValue(true),
  };
  const service = new PasswordTokensService(
    prisma as unknown as PrismaService,
    mail as unknown as MailService,
  );
  return { service, prisma, mail, passwordToken };
}

describe('PasswordTokensService', () => {
  it('stores only the hash and emails a link with the raw token', async () => {
    const { service, passwordToken, mail } = setup();
    await service.sendReset({ id: 'u1', email: 'a@b.cl', name: 'Ana' });

    const stored = passwordToken.create.mock.calls[0][0].data;
    const sent = mail.send.mock.calls[0][0];
    const raw = decodeURIComponent(/token=([^"\s<]+)/.exec(sent.text)![1]);
    expect(stored.tokenHash).toBe(hashPasswordToken(raw));
    expect(stored.tokenHash).not.toBe(raw);
    expect(stored.purpose).toBe('RESET');
    expect(passwordToken.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u1', usedAt: null, purpose: { not: 'VERIFY' } },
      data: { usedAt: matching.any(Date) },
    });
  });

  it('confirms the email with a verification link, which cannot set a password', async () => {
    const token = {
      id: 't1',
      userId: 'u1',
      purpose: 'VERIFY',
      usedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: { id: 'u1', email: 'a@b.cl', name: 'Ana' },
    };
    const { service, prisma } = setup({ token });
    await expect(
      service.consume('x'.repeat(40), 'nueva-clave'),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.verifyEmail('x'.repeat(40))).resolves.toEqual({
      ok: true,
      email: 'a@b.cl',
    });
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: 'u1', email: 'a@b.cl', emailVerifiedAt: null },
      data: { emailVerifiedAt: matching.any(Date) },
    });
  });

  it('a password link cannot be used to confirm the email', async () => {
    const { service } = setup({
      token: {
        purpose: 'RESET',
        usedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        user: {},
      },
    });
    await expect(service.verifyEmail('x'.repeat(40))).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('only schools with a confirmed professor send invitations', async () => {
    const { service, prisma } = setup();
    prisma.dojoMembership.count
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(1);
    await expect(service.assertSchoolCanInvite('dojo-1')).rejects.toThrow(
      'Confirma tu correo',
    );
    await expect(
      service.assertSchoolCanInvite('dojo-1'),
    ).resolves.toBeUndefined();
  });

  it('answers the same for unknown emails without sending', async () => {
    const { service, mail } = setup({ user: null });
    await expect(service.requestReset('nadie@x.cl')).resolves.toEqual({
      ok: true,
    });
    expect(mail.send).not.toHaveBeenCalled();
  });

  it('rejects expired or used tokens', async () => {
    const expired = setup({
      token: { usedAt: null, expiresAt: new Date(Date.now() - 1000), user: {} },
    });
    await expect(
      expired.service.consume('x'.repeat(40), 'nueva-clave'),
    ).rejects.toBeInstanceOf(BadRequestException);
    const used = setup({
      token: {
        usedAt: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
        user: {},
      },
    });
    await expect(used.service.inspect('x'.repeat(40))).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('sets the password, clears the forced change and closes sessions', async () => {
    const { service, prisma } = setup({
      token: {
        userId: 'u1',
        purpose: 'INVITE',
        usedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        user: { id: 'u1', email: 'a@b.cl', name: 'Ana' },
      },
    });
    await expect(
      service.consume('x'.repeat(40), 'nueva-clave'),
    ).resolves.toEqual({
      ok: true,
      email: 'a@b.cl',
    });
    expect(prisma.user.update.mock.calls[0][0].data.mustChangePassword).toBe(
      false,
    );
    expect(prisma.refreshToken.updateMany).toHaveBeenCalled();
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: 'u1', emailVerifiedAt: null },
      data: { emailVerifiedAt: matching.any(Date) },
    });
  });
});
