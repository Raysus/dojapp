import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomInt,
} from 'crypto';
import { toString as renderQrCode } from 'qrcode';
import { PrismaService } from '../prisma/prisma.service';
import { generateTotpSecret, otpauthUrl, verifyTotp } from './totp';

const ISSUER = 'Dojirapp';
// Wrong codes on authenticated routes are 400: the web client treats any 401 there as an expired session.
const RECOVERY_CODE_COUNT = 10;
const RECOVERY_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

function encryptionKey(): Buffer {
  const raw = process.env.MFA_ENCRYPTION_KEY?.trim();
  if (raw) {
    const key = Buffer.from(raw, 'base64');
    if (key.length !== 32)
      throw new Error('MFA_ENCRYPTION_KEY debe ser 32 bytes en base64');
    return key;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Missing MFA_ENCRYPTION_KEY environment variable');
  }
  return createHash('sha256')
    .update(`dojirapp-mfa-dev:${process.env.JWT_SECRET ?? ''}`)
    .digest();
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [
    'v1',
    iv.toString('base64'),
    cipher.getAuthTag().toString('base64'),
    data.toString('base64'),
  ].join('.');
}

export function decryptSecret(stored: string): string {
  const [version, iv, tag, data] = stored.split('.');
  if (version !== 'v1' || !iv || !tag || !data)
    throw new Error('Secreto MFA con formato inválido');
  const decipher = createDecipheriv(
    'aes-256-gcm',
    encryptionKey(),
    Buffer.from(iv, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(data, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

function hashRecoveryCode(code: string): string {
  return createHash('sha256').update(normalizeRecoveryCode(code)).digest('hex');
}

function normalizeRecoveryCode(code: string): string {
  return code.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function generateRecoveryCodes(): string[] {
  return Array.from({ length: RECOVERY_CODE_COUNT }, () => {
    const chars = Array.from(
      { length: 10 },
      () => RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)],
    );
    return `${chars.slice(0, 5).join('')}-${chars.slice(5).join('')}`;
  });
}

@Injectable()
export class MfaService {
  constructor(private prisma: PrismaService) {}

  private async loadUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        password: true,
        mfaSecret: true,
        mfaPendingSecret: true,
        mfaEnabledAt: true,
        mfaLastStep: true,
        mfaRecoveryCodes: true,
      },
    });
    if (!user) throw new NotFoundException('Usuario no encontrado');
    return user;
  }

  async status(userId: string) {
    const user = await this.loadUser(userId);
    return {
      enabled: Boolean(user.mfaEnabledAt),
      enabledAt: user.mfaEnabledAt,
      recoveryCodesLeft: user.mfaRecoveryCodes.length,
    };
  }

  async setup(userId: string) {
    const user = await this.loadUser(userId);
    if (user.mfaEnabledAt)
      throw new BadRequestException(
        'La verificación en dos pasos ya está activa',
      );

    const secret = generateTotpSecret();
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaPendingSecret: encryptSecret(secret) },
    });
    const url = otpauthUrl(secret, user.email, ISSUER);
    const qrSvg = await renderQrCode(url, {
      type: 'svg',
      margin: 1,
      errorCorrectionLevel: 'M',
    });
    return { secret, otpauthUrl: url, qrSvg };
  }

  /** Activates MFA; returns the one-time recovery codes (shown once, stored hashed). */
  async enable(userId: string, code: string) {
    const user = await this.loadUser(userId);
    if (user.mfaEnabledAt)
      throw new BadRequestException(
        'La verificación en dos pasos ya está activa',
      );
    if (!user.mfaPendingSecret)
      throw new BadRequestException('Primero genera el código QR');

    const step = verifyTotp(decryptSecret(user.mfaPendingSecret), code.trim());
    if (step === null)
      throw new BadRequestException(
        'Código incorrecto. Revisa la hora del teléfono e inténtalo de nuevo.',
      );

    const recoveryCodes = generateRecoveryCodes();
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        mfaSecret: user.mfaPendingSecret,
        mfaPendingSecret: null,
        mfaEnabledAt: new Date(),
        mfaLastStep: step,
        mfaRecoveryCodes: recoveryCodes.map(hashRecoveryCode),
      },
    });
    return { recoveryCodes };
  }

  async disable(userId: string, password: string, code: string) {
    const user = await this.loadUser(userId);
    if (!user.mfaEnabledAt) return { ok: true };
    if (!(await bcrypt.compare(password, user.password))) {
      throw new BadRequestException('Contraseña incorrecta');
    }
    if (!(await this.verifyForUser(userId, code))) {
      throw new BadRequestException('Código incorrecto');
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        mfaSecret: null,
        mfaPendingSecret: null,
        mfaEnabledAt: null,
        mfaLastStep: null,
        mfaRecoveryCodes: [],
      },
    });
    return { ok: true };
  }

  async regenerateRecoveryCodes(userId: string, code: string) {
    const user = await this.loadUser(userId);
    if (!user.mfaEnabledAt)
      throw new BadRequestException(
        'La verificación en dos pasos no está activa',
      );
    if (!(await this.verifyForUser(userId, code))) {
      throw new BadRequestException('Código incorrecto');
    }
    const recoveryCodes = generateRecoveryCodes();
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaRecoveryCodes: recoveryCodes.map(hashRecoveryCode) },
    });
    return { recoveryCodes };
  }

  /**
   * Accepts a 6-digit TOTP (each time step only once) or an unused recovery code (consumed).
   */
  async verifyForUser(userId: string, rawCode: string): Promise<boolean> {
    const user = await this.loadUser(userId);
    if (!user.mfaEnabledAt || !user.mfaSecret) return false;
    const code = rawCode.trim();

    if (/^\d{6}$/.test(code.replace(/\s/g, ''))) {
      const step = verifyTotp(
        decryptSecret(user.mfaSecret),
        code.replace(/\s/g, ''),
      );
      if (step === null) return false;
      const { count } = await this.prisma.user.updateMany({
        where: {
          id: userId,
          OR: [{ mfaLastStep: null }, { mfaLastStep: { lt: step } }],
        },
        data: { mfaLastStep: step },
      });
      return count === 1;
    }

    const hash = hashRecoveryCode(code);
    if (!user.mfaRecoveryCodes.includes(hash)) return false;
    const { count } = await this.prisma.user.updateMany({
      where: { id: userId, mfaRecoveryCodes: { has: hash } },
      data: {
        mfaRecoveryCodes: user.mfaRecoveryCodes.filter((h) => h !== hash),
      },
    });
    return count === 1;
  }
}
