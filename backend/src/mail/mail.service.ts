import { Injectable, Logger } from '@nestjs/common';

export type MailMessage = {
  to: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
};

const RESEND_URL = 'https://api.resend.com/emails';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  private get apiKey() {
    return process.env.RESEND_API_KEY?.trim() || '';
  }

  get enabled() {
    return this.apiKey.length > 0;
  }

  get from() {
    return process.env.MAIL_FROM?.trim() || 'Dojirapp <no-reply@dojirapp.cl>';
  }

  get replyTo() {
    return process.env.MAIL_REPLY_TO?.trim() || 'contacto@dojirapp.cl';
  }

  /** Returns false when mail is disabled or the provider rejects the message. Never throws. */
  async send(message: MailMessage, idempotencyKey?: string): Promise<boolean> {
    if (!this.enabled) {
      this.logger.warn(
        `Correo no enviado (RESEND_API_KEY vacío): "${message.subject}"`,
      );
      return false;
    }
    try {
      const res = await fetch(RESEND_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
        },
        body: JSON.stringify({
          from: this.from,
          to: [message.to],
          reply_to: message.replyTo || this.replyTo,
          subject: message.subject,
          html: message.html,
          text: message.text,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        const detail = (await res.text()).slice(0, 300);
        this.logger.error(`Resend respondió ${res.status}: ${detail}`);
        return false;
      }
      return true;
    } catch (err) {
      this.logger.error(`Fallo al enviar correo: ${(err as Error).message}`);
      return false;
    }
  }
}
