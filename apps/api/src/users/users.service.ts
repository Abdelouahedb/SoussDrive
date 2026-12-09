import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { DriverEarningsDto, MeDto, PublicUserDto } from '@soussdrive/shared';
import type { z } from 'zod';
import type { updateProfileSchema } from '@soussdrive/shared';
import { Prisma } from '../generated/prisma/client.js';
import { publicUserSelect, toMe, toPublicUser } from '../common/mappers.js';
import { EmailVerificationService } from '../email/email-verification.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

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
    const phoneChanged = data.phone !== undefined && data.phone !== user.phone;
    if (phoneChanged) {
      const taken = await this.prisma.user.count({ where: { phone: data.phone, id: { not: id } } });
      if (taken) throw new ConflictException('Ce numéro de téléphone est déjà utilisé.');
    }
    try {
      await this.prisma.user.update({
        where: { id },
        data: {
          fullName: data.fullName,
          phone: phoneChanged ? data.phone : undefined,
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
        // Deux comptes qui prennent le même numéro ou la même adresse au même moment.
        throw new ConflictException(
          phoneChanged ? 'Ce numéro de téléphone ou cette adresse e-mail est déjà utilisé.' : 'Cette adresse e-mail est déjà utilisée.',
        );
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
