import { Injectable, UnauthorizedException, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { UserRole } from '@prisma/client';
import { MfaService } from './mfa.service';

type TokenUser = {
  sub: string;
  email: string;
  role: UserRole;
  name: string;
};

const ACCESS_TTL_SEC = 60 * 60 * 2;
const REFRESH_TTL_SEC = 60 * 60 * 24 * 30;
const MFA_TOKEN_TTL_SEC = 5 * 60;
const MFA_MAX_ATTEMPTS = 5;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  /** Failed code attempts per pending MFA login (jti); single API instance. */
  private readonly mfaAttempts = new Map<
    string,
    { count: number; expiresAt: number }
  >();

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private mfa: MfaService,
  ) {}

  private hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  private signAccess(user: TokenUser) {
    return this.jwtService.sign(
      { ...user, type: 'access' as const },
      { expiresIn: ACCESS_TTL_SEC },
    );
  }

  private signRefresh(user: TokenUser) {
    return this.jwtService.sign(
      { ...user, type: 'refresh' as const, jti: randomUUID() },
      { expiresIn: REFRESH_TTL_SEC },
    );
  }

  private async persistRefresh(userId: string, refreshToken: string) {
    const tokenHash = this.hashToken(refreshToken);
    const expiresAt = new Date(Date.now() + REFRESH_TTL_SEC * 1000);
    await this.prisma.refreshToken.create({
      data: { userId, tokenHash, expiresAt },
    });
  }

  private async tokensFor(user: TokenUser) {
    const access_token = this.signAccess(user);
    const refresh_token = this.signRefresh(user);
    await this.persistRefresh(user.sub, refresh_token);
    return {
      access_token,
      refresh_token,
      token_type: 'Bearer',
      expires_in: ACCESS_TTL_SEC,
    };
  }

  async login(email: string, password: string) {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        password: true,
        role: true,
        name: true,
        mfaEnabledAt: true,
        accessMode: true,
      },
    });

    if (!user || user.accessMode === 'MANAGED') {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const isValid = await bcrypt.compare(password, user.password);

    if (!isValid) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    if (user.mfaEnabledAt) {
      const mfa_token = this.jwtService.sign(
        { sub: user.id, type: 'mfa' as const, jti: randomUUID() },
        { expiresIn: MFA_TOKEN_TTL_SEC },
      );
      return { mfa_required: true as const, mfa_token };
    }

    return this.tokensFor({
      sub: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
    });
  }

  async loginWithMfa(mfaToken: string, code: string) {
    let payload: { sub: string; type?: string; jti?: string; exp?: number };
    try {
      payload = this.jwtService.verify(mfaToken);
    } catch {
      throw new UnauthorizedException(
        'La verificación expiró. Vuelve a ingresar tu contraseña.',
      );
    }
    if (payload.type !== 'mfa' || !payload.jti) {
      throw new UnauthorizedException(
        'La verificación expiró. Vuelve a ingresar tu contraseña.',
      );
    }

    const now = Date.now();
    for (const [key, entry] of this.mfaAttempts) {
      if (entry.expiresAt <= now) this.mfaAttempts.delete(key);
    }
    const attempts = this.mfaAttempts.get(payload.jti);
    if (attempts && attempts.count >= MFA_MAX_ATTEMPTS) {
      throw new UnauthorizedException(
        'Demasiados intentos. Vuelve a ingresar tu contraseña.',
      );
    }

    if (!(await this.mfa.verifyForUser(payload.sub, code))) {
      this.mfaAttempts.set(payload.jti, {
        count: (attempts?.count ?? 0) + 1,
        expiresAt: (payload.exp ?? now / 1000 + MFA_TOKEN_TTL_SEC) * 1000,
      });
      throw new UnauthorizedException('Código incorrecto');
    }
    this.mfaAttempts.set(payload.jti, {
      count: MFA_MAX_ATTEMPTS,
      expiresAt: (payload.exp ?? now / 1000 + MFA_TOKEN_TTL_SEC) * 1000,
    });

    return this.issueTokensForUser(payload.sub);
  }

  async refresh(refreshToken: string) {
    try {
      const payload = this.jwtService.verify<{
        sub: string;
        email: string;
        role: UserRole;
        type?: string;
      }>(refreshToken);

      if (payload.type !== 'refresh') {
        throw new UnauthorizedException('Refresh token inválido');
      }

      const tokenHash = this.hashToken(refreshToken);
      const stored = await this.prisma.refreshToken.findUnique({
        where: { tokenHash },
      });

      if (
        !stored ||
        stored.revokedAt ||
        stored.expiresAt.getTime() <= Date.now()
      ) {
        throw new UnauthorizedException('Refresh token inválido o expirado');
      }

      // Rotate: revoke current token
      await this.prisma.refreshToken.update({
        where: { id: stored.id },
        data: { revokedAt: new Date() },
      });

      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: {
          id: true,
          email: true,
          role: true,
          name: true,
          accessMode: true,
        },
      });

      if (!user || user.accessMode === 'MANAGED') {
        throw new UnauthorizedException('Usuario no encontrado');
      }

      return this.tokensFor({
        sub: user.id,
        email: user.email,
        role: user.role,
        name: user.name,
      });
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
      this.logger.warn(`Refresh falló: ${(err as Error).message}`);
      throw new UnauthorizedException('Refresh token inválido o expirado');
    }
  }

  async issueTokensForUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        role: true,
        name: true,
        accessMode: true,
      },
    });
    if (!user || user.accessMode === 'MANAGED') {
      throw new UnauthorizedException('Usuario no encontrado');
    }
    return this.tokensFor({
      sub: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
    });
  }

  async logout(refreshToken?: string, userId?: string) {
    if (refreshToken) {
      const tokenHash = this.hashToken(refreshToken);
      await this.prisma.refreshToken.updateMany({
        where: { tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return { ok: true };
    }

    if (userId) {
      await this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    return { ok: true };
  }
}
