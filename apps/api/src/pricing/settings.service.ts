import { Injectable } from '@nestjs/common';
import { DEFAULT_PRICING, type PricingSettings } from '@soussdrive/shared';
import { PrismaService } from '../prisma/prisma.service.js';

/** Paramètres tarifaires stockés en base (ligne unique id = 1), créés avec les valeurs par défaut au besoin. */
@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async get(): Promise<PricingSettings> {
    const row = await this.prisma.settings.upsert({
      where: { id: 1 },
      update: {},
      create: { id: 1, ...DEFAULT_PRICING },
    });
    const { id: _id, updatedAt: _u, ...settings } = row;
    return settings;
  }

  async update(next: PricingSettings): Promise<PricingSettings> {
    await this.prisma.settings.upsert({
      where: { id: 1 },
      update: next,
      create: { id: 1, ...next },
    });
    return this.get();
  }
}
