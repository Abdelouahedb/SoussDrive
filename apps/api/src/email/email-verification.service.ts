import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { EMAIL_CODE_MAX_ATTEMPTS, EMAIL_CODE_TTL_MINUTES } from '@soussdrive/shared';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const TTL_MS = EMAIL_CODE_TTL_MINUTES * 60_000;
/** Délai minimum entre deux envois de code. */
const RESEND_DELAY_MS = 60_000;

/**
 * Vérification de l'adresse e-mail par un code à 6 chiffres.
 * Le code n'est jamais stocké en clair : seule son empreinte HMAC est en base.
 * La vérification ne bloque rien dans l'app : elle ajoute le badge « E-mail vérifié ».
 */
@Injectable()
export class EmailVerificationService {
  private readonly logger = new Logger(EmailVerificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  private hash(userId: string, code: string) {
    return createHmac('sha256', config.jwtRefreshSecret).update(`${userId}:${code}`).digest('hex');
  }

  async sendCode(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Compte introuvable.');
    if (!user.email) throw new BadRequestException('Ajoutez d’abord une adresse e-mail à votre profil.');
    if (user.emailVerifiedAt) throw new ConflictException('Votre adresse e-mail est déjà vérifiée.');

    const sentAt = user.emailCodeExpiresAt ? user.emailCodeExpiresAt.getTime() - TTL_MS : 0;
    if (Date.now() - sentAt < RESEND_DELAY_MS) {
      throw new HttpException('Un code vient d’être envoyé. Attendez une minute avant d’en demander un autre.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        emailCodeHash: this.hash(userId, code),
        emailCodeExpiresAt: new Date(Date.now() + TTL_MS),
        emailCodeAttempts: 0,
      },
    });
    try {
      await this.mail.sendVerificationCode(user.email, user.fullName, code);
    } catch (err) {
      this.logger.error(`Échec d'envoi de l'e-mail : ${(err as Error).message}`);
      // On permet de redemander un code tout de suite si l'envoi a échoué.
      await this.prisma.user.update({ where: { id: userId }, data: { emailCodeExpiresAt: null, emailCodeHash: null } });
      throw new ServiceUnavailableException('L’e-mail n’a pas pu être envoyé. Réessayez dans un instant.');
    }
  }

  /** Envoi automatique (inscription, changement d'adresse) : un échec ne doit pas bloquer l'action. */
  async sendCodeQuietly(userId: string): Promise<void> {
    try {
      await this.sendCode(userId);
    } catch (err) {
      this.logger.warn(`Code non envoyé automatiquement : ${(err as Error).message}`);
    }
  }

  async verify(userId: string, code: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Compte introuvable.');
    if (user.emailVerifiedAt) return;
    if (!user.emailCodeHash || !user.emailCodeExpiresAt || user.emailCodeExpiresAt.getTime() < Date.now()) {
      throw new BadRequestException('Ce code a expiré. Demandez un nouveau code.');
    }
    if (user.emailCodeAttempts >= EMAIL_CODE_MAX_ATTEMPTS) {
      throw new HttpException('Trop d’essais. Demandez un nouveau code.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const expected = Buffer.from(user.emailCodeHash, 'hex');
    const given = Buffer.from(this.hash(userId, code), 'hex');
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
      // Incrément conditionnel : deux essais simultanés ne dépassent pas la limite.
      await this.prisma.user.updateMany({
        where: { id: userId, emailCodeAttempts: { lt: EMAIL_CODE_MAX_ATTEMPTS } },
        data: { emailCodeAttempts: { increment: 1 } },
      });
      const left = EMAIL_CODE_MAX_ATTEMPTS - user.emailCodeAttempts - 1;
      throw new BadRequestException(
        left > 0 ? `Code incorrect. Il vous reste ${left} essai${left > 1 ? 's' : ''}.` : 'Code incorrect. Demandez un nouveau code.',
      );
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { emailVerifiedAt: new Date(), emailCodeHash: null, emailCodeExpiresAt: null, emailCodeAttempts: 0 },
    });
  }
}
