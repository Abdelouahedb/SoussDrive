import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { DriverEarningsDto, MeDto, PublicUserDto } from '@soussdrive/shared';
import type { z } from 'zod';
import type { updateProfileSchema } from '@soussdrive/shared';
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { Prisma } from '../generated/prisma/client.js';
import { publicUserSelect, toMe, toPublicUser } from '../common/mappers.js';
import { EmailVerificationService } from '../email/email-verification.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UPLOAD_ROOT } from './uploads.js';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emailVerification: EmailVerificationService,
  ) {}

  async me(id: string): Promise<MeDto> {
    const user = await this.prisma.user.findUnique({ where: { id }, include: { driverProfile: true } });
    if (!user) throw new NotFoundException('Compte introuvable.');
    return toMe(user);
  }

  async update(id: string, data: z.output<typeof updateProfileSchema>): Promise<MeDto> {
    const user = await this.prisma.user.findUnique({ where: { id }, include: { driverProfile: true } });
    if (!user) throw new NotFoundException('Compte introuvable.');
    if (data.vehicle && user.role !== 'DRIVER') throw new BadRequestException('Seuls les conducteurs ont un véhicule.');
    const v = data.vehicle;
    const emailChanged = data.email !== undefined && data.email.toLowerCase() !== user.email;
    try {
      await this.prisma.user.update({
        where: { id },
        data: {
          fullName: data.fullName,
          email: data.email?.toLowerCase(),
          // Nouvelle adresse = nouvelle vérification.
          ...(emailChanged
            ? { emailVerifiedAt: null, emailCodeHash: null, emailCodeExpiresAt: null, emailCodeAttempts: 0 }
            : {}),
          driverProfile: v
            ? {
                upsert: {
                  create: { vehicleType: v.type, vehicleModel: v.model, plate: v.plate.toUpperCase(), seats: v.type === 'MOTO' ? 1 : v.seats },
                  update: { vehicleType: v.type, vehicleModel: v.model, plate: v.plate.toUpperCase(), seats: v.type === 'MOTO' ? 1 : v.seats },
                },
              }
            : undefined,
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('Cette adresse e-mail est déjà utilisée.');
      }
      throw err;
    }
    if (emailChanged) void this.emailVerification.sendCodeQuietly(id);
    return this.me(id);
  }

  /** Envoie (ou renvoie) le code de vérification à l'adresse du profil. */
  async sendEmailCode(id: string): Promise<void> {
    await this.emailVerification.sendCode(id);
  }

  async verifyEmail(id: string, code: string): Promise<MeDto> {
    await this.emailVerification.verify(id, code);
    return this.me(id);
  }

  /** F8 : le conducteur envoie la photo de son permis ; un administrateur la vérifie ensuite. */
  async submitLicense(id: string, filename: string): Promise<MeDto> {
    const profile = await this.prisma.driverProfile.findUnique({ where: { userId: id } });
    if (!profile) {
      await unlink(join(UPLOAD_ROOT, filename)).catch(() => undefined);
      throw new BadRequestException('Complétez d’abord votre profil conducteur.');
    }
    if (profile.licenseFrontPath) await unlink(join(UPLOAD_ROOT, profile.licenseFrontPath)).catch(() => undefined);
    await this.prisma.driverProfile.update({
      where: { userId: id },
      data: { licenseFrontPath: filename, licenseStatus: 'PENDING' },
    });
    return this.me(id);
  }

  async publicProfile(id: string): Promise<PublicUserDto> {
    const user = await this.prisma.user.findUnique({ where: { id }, select: publicUserSelect });
    if (!user) throw new NotFoundException('Utilisateur introuvable.');
    return toPublicUser(user);
  }

  /** Gains du conducteur sur les courses confirmées, commission SoussDrive déduite. */
  async earnings(driverId: string): Promise<DriverEarningsDto> {
    const rides = await this.prisma.rideRequest.findMany({
      where: { driverId, status: 'CONFIRMED' },
      select: { finalPriceMad: true, priceMad: true, commission: { select: { amountMad: true, rate: true } } },
    });
    let grossMad = 0;
    let commissionMad = 0;
    for (const r of rides) {
      const price = r.finalPriceMad ?? r.priceMad;
      grossMad += price;
      commissionMad += r.commission?.amountMad ?? 0;
    }
    const round = (n: number) => Math.round(n * 100) / 100;
    return { rides: rides.length, grossMad: round(grossMad), commissionMad: round(commissionMad), netMad: round(grossMad - commissionMad) };
  }
}
