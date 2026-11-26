import { Injectable } from '@nestjs/common';
import { computeMinPrice, type QuoteDto, type QuoteInput, type VehicleType } from '@soussdrive/shared';
import { RoutingService } from './routing.service.js';
import { SettingsService } from './settings.service.js';

@Injectable()
export class PricingService {
  constructor(
    private readonly routing: RoutingService,
    private readonly settings: SettingsService,
  ) {}

  /** Prix minimum calculé côté serveur : l'app l'affiche, mais c'est toujours le serveur qui décide. */
  async quote(input: Pick<QuoteInput, 'origin' | 'destination'> & { vehicleType: VehicleType }): Promise<QuoteDto> {
    const [route, settings] = await Promise.all([
      this.routing.distance(input.origin, input.destination),
      this.settings.get(),
    ]);
    return {
      ...computeMinPrice(route.distanceKm, input.vehicleType, settings),
      vehicleType: input.vehicleType,
      distanceSource: route.source,
    };
  }
}
