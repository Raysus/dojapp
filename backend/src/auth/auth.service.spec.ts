import { matching } from '../../test/matchers';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { MfaService } from './mfa.service';

describe('AuthService', () => {
  let service: AuthService;
  const jwt = new JwtService({ secret: 'test-secret' });
  const prisma = {
    user: { findUnique: jest.fn() },
    refreshToken: { create: jest.fn() },
  };
  const mfa = { verifyForUser: jest.fn() };
  let passwordHash: string;

  beforeAll(async () => {
    passwordHash = await bcrypt.hash('secreto123', 4);
  });

  beforeEach(async () => {
    jest.resetAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: jwt },
        { provide: MfaService, useValue: mfa },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  const user = (mfaEnabledAt: Date | null) => ({
    id: 'u1',
    email: 'a@b.cl',
    password: passwordHash,
    role: 'ADMIN',
    name: 'Admin',
    mfaEnabledAt,
  });

  it('issues tokens directly when MFA is off', async () => {
    prisma.user.findUnique.mockResolvedValue(user(null));
    const res = await service.login('a@b.cl', 'secreto123');
    expect(res).toHaveProperty('access_token');
    expect(prisma.refreshToken.create).toHaveBeenCalled();
  });

  it('asks for the second factor when MFA is on, without issuing session tokens', async () => {
    prisma.user.findUnique.mockResolvedValue(user(new Date()));
    const res = await service.login('a@b.cl', 'secreto123');
    expect(res).toEqual({
      mfa_required: true,
      mfa_token: matching.any(String),
    });
    expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    expect(jwt.decode((res as { mfa_token: string }).mfa_token)).toMatchObject({
      type: 'mfa',
      sub: 'u1',
    });
  });

  it('rejects a wrong password before any MFA step', async () => {
    prisma.user.findUnique.mockResolvedValue(user(new Date()));
    await expect(service.login('a@b.cl', 'otra-clave')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('completes login with a valid code and blocks reuse of the same mfa token', async () => {
    prisma.user.findUnique.mockResolvedValue(user(new Date()));
    const { mfa_token } = (await service.login('a@b.cl', 'secreto123')) as {
      mfa_token: string;
    };
    mfa.verifyForUser.mockResolvedValue(true);

    const res = await service.loginWithMfa(mfa_token, '123456');
    expect(res).toHaveProperty('access_token');
    await expect(service.loginWithMfa(mfa_token, '123456')).rejects.toThrow(
      'Demasiados intentos',
    );
  });

  it('locks the mfa token after 5 wrong codes', async () => {
    prisma.user.findUnique.mockResolvedValue(user(new Date()));
    const { mfa_token } = (await service.login('a@b.cl', 'secreto123')) as {
      mfa_token: string;
    };
    mfa.verifyForUser.mockResolvedValue(false);

    for (let i = 0; i < 5; i++) {
      await expect(service.loginWithMfa(mfa_token, '000000')).rejects.toThrow(
        'Código incorrecto',
      );
    }
    mfa.verifyForUser.mockResolvedValue(true);
    await expect(service.loginWithMfa(mfa_token, '123456')).rejects.toThrow(
      'Demasiados intentos',
    );
  });

  it('does not accept access or refresh tokens as mfa tokens', async () => {
    const access = jwt.sign({ sub: 'u1', type: 'access', jti: 'x' });
    await expect(service.loginWithMfa(access, '123456')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(mfa.verifyForUser).not.toHaveBeenCalled();
  });
});
