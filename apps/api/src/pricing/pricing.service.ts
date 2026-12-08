import { Injectable } from '@nestjs/common';
import { FALLBACK_SPEED_KMH, minPriceFor, TRIP_LEGS, type QuoteDto, type QuoteInput, type TripType, type VehicleType } from '@soussdrive/shared';
import { RoutingService } from './routing.service.js';
import { SettingsService } from './settings.service.js';

@Injectable()
export class PricingService {
  constructor(
    private readonly routing: RoutingService,
    private readonly settings: SettingsService,
  ) {}

  /**
   * Prix minimum calculé côté serveur : l'app l'affiche, mais c'est toujours le serveur qui décide.
   * `distanceKm` et `durationMin` sont ceux d'un trajet simple ; le prix couvre aussi le retour d'une excursion.
   */
  async quote(
    input: Pick<QuoteInput, 'origin' | 'destination'> & { vehicleType: VehicleType; tripType?: TripType },
  ): Promise<QuoteDto> {
    const tripType = input.tripType ?? 'ONE_WAY';
    const [route, settings] = await Promise.all([
      this.routing.route(input.origin, input.destination),
      this.settings.get(),
    ]);
    return {
      ...minPriceFor(route.distanceKm, tripType, input.vehicleType, settings),
      distanceKm: route.distanceKm,
      tripType,
      totalKm: Math.round(route.distanceKm * TRIP_LEGS[tripType] * 100) / 100,
      durationMin: Math.round(route.durationMin ?? (route.distanceKm / FALLBACK_SPEED_KMH) * 60),
      vehicleType: input.vehicleType,
      distanceSource: route.source,
    };
  }
}
