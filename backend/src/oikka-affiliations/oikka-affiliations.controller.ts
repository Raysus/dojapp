import {
  Body,
  Controller,
  HttpCode,
  Post,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Throttle } from '@nestjs/throttler';
import { MailService } from '../mail/mail.service';
import { oikkaAffiliationEmail } from '../mail/mail.templates';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Roles } from '../authorization/decorators/roles.decorator';
import { RolesGuard } from '../authorization/guards/roles.guard';
import { NotifyOikkaAffiliationDto } from './oikka-affiliations.dto';

const recipients = {
  CARLOS: 'senseialvear@gmail.com',
  CHASE: 'masterchase@oikka.com',
} as const;

@Controller('admin/oikka-affiliations')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class OikkaAffiliationsController {
  constructor(private readonly mail: MailService) {}

  @Post('notify')
  @Throttle({ default: { limit: 10, ttl: 60 * 60_000 } })
  @HttpCode(200)
  // The route only sends to the two published OIKKA representatives. It cannot accept an arbitrary address.
  notify(@Body() dto: NotifyOikkaAffiliationDto) {
    return this.send(dto);
  }

  private async send(dto: NotifyOikkaAffiliationDto) {
    if (!this.mail.enabled) {
      throw new ServiceUnavailableException(
        'El envío de correo no está disponible.',
      );
    }
    const sent = await this.mail.send(
      oikkaAffiliationEmail({ to: recipients[dto.recipient], request: dto }),
      `oikka-affiliation-${dto.requestId}-${dto.recipient.toLowerCase()}`,
    );
    if (!sent)
      throw new ServiceUnavailableException('No se pudo enviar la derivación.');
    return { ok: true };
  }
}
