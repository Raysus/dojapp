import { UnauthorizedException } from '@nestjs/common';
import type { JwtStrategy } from './jwt.strategy';
import type { AccessTokenPayload } from './authenticated-request';
import type { PrismaService } from '../prisma/prisma.service';

describe('Current account authorization', () => {
  const db = { user: { findUnique: jest.fn() } };
  let strategy: JwtStrategy;
  const previousSecret = process.env.JWT_SECRET;
  const payload: AccessTokenPayload = {
    sub: 'account',
    email: 'account@example.test',
    role: 'ADMIN',
    type: 'access',
  };
  beforeAll(() => {
    process.env.JWT_SECRET ??= 'disposable-unit-test-secret-not-for-production';
    const { JwtStrategy: StrategyClass } = jest.requireActual<{
      JwtStrategy: typeof JwtStrategy;
    }>('./jwt.strategy');
    strategy = new StrategyClass(db as unknown as PrismaService);
  });
  afterAll(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  beforeEach(() => {
    jest.resetAllMocks();
  });
  it('applies a role reduction without waiting for token expiration', async () => {
    db.user.findUnique.mockResolvedValue({
      accessMode: 'INDEPENDENT',
      role: 'STUDENT',
    });
    await expect(strategy.validate(payload)).resolves.toMatchObject({
      sub: 'account',
      role: 'STUDENT',
    });
    expect(db.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'account' },
      select: { accessMode: true, role: true },
    });
  });
  it('uses the current role on each request', async () => {
    db.user.findUnique
      .mockResolvedValueOnce({ accessMode: 'INDEPENDENT', role: 'ADMIN' })
      .mockResolvedValueOnce({ accessMode: 'INDEPENDENT', role: 'PROFESSOR' });
    expect((await strategy.validate(payload)).role).toBe('ADMIN');
    expect((await strategy.validate(payload)).role).toBe('PROFESSOR');
  });
  it('rejects deleted or guardian-managed accounts even with an unexpired token', async () => {
    db.user.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ accessMode: 'MANAGED', role: 'STUDENT' });
    await expect(strategy.validate(payload)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(strategy.validate(payload)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
  it('does not accept a refresh token as an access token', async () => {
    await expect(
      strategy.validate({ ...payload, type: 'refresh' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(db.user.findUnique).not.toHaveBeenCalled();
  });
});
