import { PrismaService } from '../prisma/prisma.service';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UserRole } from '@prisma/client';

const JWT_SECRET = process.env.JWT_SECRET
if (!JWT_SECRET) {
  throw new Error('Missing JWT_SECRET environment variable')
}

type JwtPayload = {
  sub: string
  email: string
  role: UserRole
  name?: string
  type?: string
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: JWT_SECRET,
    })
  }

  async validate(payload: JwtPayload) {
    if (payload.type !== 'access') {
      throw new UnauthorizedException('Token de acceso requerido')
    }
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { accessMode: true },
    });
    if (!user || user.accessMode === 'MANAGED')
      throw new UnauthorizedException(
        'Este perfil es gestionado por su apoderado',
      );
    return payload;
  }
}
