import { ConflictException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { AuthResponse } from '@soussdrive/shared';
import argon2 from 'argon2';
import { config } from '../config.js';
import { Prisma } from '../generated/prisma/client.js';
import { toMe } from '../common/mappers.js';
import { EmailVerificationService } from '../email/email-verification.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AccessPayload } from '../common/auth.guard.js';
import { LoginAttempts } from './login-attempts.js';

interface RefreshPayload {
  sub: string;
  ver: number;
}

export interface RegisterData {
  fullName: string;
  phone: string;
  email?: string;
  password: string;
  role: 'CLIENT' | 'DRIVER';
  vehicle?: { type: 'CAR' | 'MOTO'; model: string; plate: string; seats: number };
}

@Injectable()
export class AuthService {
  private readonly attempts = new LoginAttempts();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly emailVerification: EmailVerificationService,
  ) {}

  async register(data: RegisterData): Promise<AuthResponse> {
    const passwordHash = await argon2.hash(data.password);
    try {
      const user = await this.prisma.user.create({
        data: {
          fullName: data.fullName,
          phone: data.phone,
          email: data.email ?? null,
          passwordHash,
          role: data.role,
          driverProfile:
            data.role === 'DRIVER' && data.vehicle
              ? {
                  create: {
                    vehicleType: data.vehicle.type,
                    vehicleModel: data.vehicle.model,
                    plate: data.vehicle.plate.toUpperCase(),
                    seats: data.vehicle.type === 'MOTO' ? 1 : data.vehicle.seats,
                  },
                }
              : undefined,
        },
        include: { driverProfile: true },
      });
      // Le code part en arrière-plan : l'inscription ne dépend pas du serveur e-mail.
      if (user.email) void this.emailVerification.sendCodeQuietly(user.id);
      return this.issue(user);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('Un compte existe déjà avec ce numéro ou cet e-mail.');
      }
      throw err;
    }
  }

  async login(phone: string, password: string): Promise<AuthResponse> {
    this.attempts.assertAllowed(phone);
    const user = await this.prisma.user.findUnique({ where: { phone }, include: { driverProfile: true } });
    // Même message dans les deux cas pour ne pas révéler quels numéros sont inscrits.
    const ok = user ? await argon2.verify(user.passwordHash, password) : false;
    if (!user || !ok) {
      this.attempts.fail(phone);
      throw new UnauthorizedException('Numéro ou mot de passe incorrect.');
    }
    this.attempts.succeed(phone);
    if (!user.isActive) throw new ForbiddenException('Ce compte a été suspendu. Contactez le support SoussDrive.');
    return this.issue(user);
  }

  async refresh(refreshToken: string): Promise<AuthResponse> {
    let payload: RefreshPayload;
    try {
      payload = await this.jwt.verifyAsync<RefreshPayload>(refreshToken, { secret: config.jwtRefreshSecret });
    } catch {
      throw new UnauthorizedException('Votre session a expiré. Reconnectez-vous.');
    }
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub }, include: { driverProfile: true } });
    if (!user || user.tokenVersion !== payload.ver || !user.isActive) {
      throw new UnauthorizedException('Votre session a expiré. Reconnectez-vous.');
    }
    return this.issue(user);
  }

  /** Déconnexion : invalide tous les jetons de rafraîchissement de l'utilisateur. */
  /**
   * Changement de mot de passe : l'ancien est vérifié, puis toutes les autres sessions sont fermées
   * (tokenVersion). Cet appareil reçoit de nouveaux jetons pour rester connecté.
   */
  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<AuthResponse> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !(await argon2.verify(user.passwordHash, currentPassword))) {
      throw new UnauthorizedException('Mot de passe actuel incorrect.');
    }
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await argon2.hash(newPassword), tokenVersion: { increment: 1 } },
      include: { driverProfile: true },
    });
    return this.issue(updated);
  }

  async logout(userId: string): Promise<void> {
    await this.prisma.user.update({ where: { id: userId }, data: { tokenVersion: { increment: 1 } } });
  }

  private async issue(
    user: Prisma.UserGetPayload<{ include: { driverProfile: true } }>,
  ): Promise<AuthResponse> {
    const access: AccessPayload = { sub: user.id, role: user.role };
    const refresh: RefreshPayload = { sub: user.id, ver: user.tokenVersion };
    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(access, { secret: config.jwtAccessSecret, expiresIn: config.jwtAccessTtl as never }),
      this.jwt.signAsync(refresh, { secret: config.jwtRefreshSecret, expiresIn: config.jwtRefreshTtl as never }),
    ]);
    return { accessToken, refreshToken, user: toMe(user) };
  }
}
