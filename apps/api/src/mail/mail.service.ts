import { Injectable, Logger } from '@nestjs/common';
import { EMAIL_CODE_TTL_MINUTES } from '@soussdrive/shared';
import nodemailer, { type Transporter } from 'nodemailer';
import { config } from '../config.js';

/**
 * Envoi des e-mails par SMTP. En développement, Mailpit (docker compose) reçoit tout
 * et l'affiche sur http://localhost:8025 : aucun e-mail ne part réellement.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: Transporter | null = null;

  private get transport(): Transporter {
    this.transporter ??= nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    });
    return this.transporter;
  }

  async sendVerificationCode(to: string, fullName: string, code: string): Promise<void> {
    const firstName = fullName.split(' ')[0];
    const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
    await this.transport.sendMail({
      from: config.mailFrom,
      to,
      subject: `${spaced} : votre code SoussDrive`,
      text: [
        `Bonjour ${firstName},`,
        '',
        `Voici votre code pour vérifier votre adresse e-mail sur SoussDrive : ${spaced}`,
        `Il est valable ${EMAIL_CODE_TTL_MINUTES} minutes.`,
        '',
        'Si vous n’avez pas demandé ce code, ignorez cet e-mail.',
      ].join('\n'),
      html: `
        <div style="font-family:Arial,sans-serif;color:#14213D;max-width:480px">
          <p>Bonjour ${escapeHtml(firstName)},</p>
          <p>Voici votre code pour vérifier votre adresse e-mail sur SoussDrive :</p>
          <p style="font-size:32px;font-weight:bold;letter-spacing:6px;margin:24px 0">${spaced}</p>
          <p>Il est valable ${EMAIL_CODE_TTL_MINUTES} minutes.</p>
          <p style="color:#5B6478;font-size:13px">Si vous n’avez pas demandé ce code, ignorez cet e-mail.</p>
        </div>`,
    });
    this.logger.log(`Code de vérification envoyé à ${maskEmail(to)}`);
  }
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** a***@gmail.com : on ne journalise jamais l'adresse complète. */
function maskEmail(email: string) {
  const [user, domain] = email.split('@');
  return `${user?.[0] ?? ''}***@${domain ?? ''}`;
}
