import { PrismaService } from '../prisma/prisma.service';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { AccessTokenPayload } from './authenticated-request';

function jwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('Missing JWT_SECRET environment variable');
  return secret;
}

const JWT_SECRET = jwtSecret();

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: JWT_SECRET,
    });
  }

  async validate(payload: AccessTokenPayload) {
    if (payload.type !== 'access') {
      throw new UnauthorizedException('Token de acceso requerido');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { accessMode: true, role: true },
    });
    if (!user || user.accessMode === 'MANAGED')
      throw new UnauthorizedException(
        'Este perfil es gestionado por su apoderado',
      );
    return { ...payload, role: user.role };
  }
}
