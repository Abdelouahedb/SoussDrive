import { Injectable, NotFoundException } from '@nestjs/common';
import {
  DEFAULT_ORIGIN,
  FALLBACK_SPEED_KMH,
  isInSoussMassaBounds,
  minPriceFor,
  type SpotCardDto,
  type SpotDetailDto,
  type SpotListDto,
  type SpotOriginDto,
  type SpotsQuery,
} from '@soussdrive/shared';
import { RoutingService, type Leg } from '../pricing/routing.service.js';
import { SettingsService } from '../pricing/settings.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { spotPhotoUrl } from './spot-photos.js';

const CACHE_TTL_MS = 10 * 60_000;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

@Injectable()
export class SpotsService {
  private version = 0;
  private readonly cache = new Map<string, { at: number; legs: Map<string, Leg> }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly routing: RoutingService,
    private readonly settings: SettingsService,
  ) {}

  /** Vide le cache des distances : à appeler quand un lieu est créé, déplacé ou masqué. */
  bumpVersion(): void {
    this.version++;
    this.cache.clear();
  }

  private origin(q: Pick<SpotsQuery, 'lat' | 'lng'>): SpotOriginDto {
    if (q.lat !== undefined && q.lng !== undefined && isInSoussMassaBounds({ lat: q.lat, lng: q.lng })) {
      return { lat: round3(q.lat), lng: round3(q.lng), isDefault: false };
    }
    return { lat: DEFAULT_ORIGIN.lat, lng: DEFAULT_ORIGIN.lng, isDefault: true };
  }

  async list(q: SpotsQuery): Promise<SpotListDto> {
    const origin = this.origin(q);
    const [spots, settings] = await Promise.all([
      this.prisma.spot.findMany({
        where: { published: true },
        orderBy: { rank: 'asc' },
        include: { photos: { orderBy: { position: 'asc' }, take: 1 } },
      }),
      this.settings.get(),
    ]);
    const legs = await this.legs(origin, spots);
    const cards = spots.map((s): SpotCardDto => {
      const leg = legs.get(s.id)!;
      return {
        id: s.id,
        name: s.name,
        city: s.city,
        province: s.province,
        coverUrl: s.photos[0] ? spotPhotoUrl(s.photos[0].file, 800) : '',
        distanceKm: leg.distanceKm,
        durationMin: leg.durationMin ?? Math.round((leg.distanceKm / FALLBACK_SPEED_KMH) * 60),
        distanceSource: leg.source,
        oneWayMinMad: minPriceFor(leg.distanceKm, 'ONE_WAY', 'CAR', settings).minPriceMad,
      };
    });
    if (q.sort === 'near') cards.sort((a, b) => a.distanceKm - b.distanceKm);
    return { origin, spots: cards };
  }

  async detail(id: string, q: Pick<SpotsQuery, 'lat' | 'lng'>): Promise<SpotDetailDto> {
    const spot = await this.prisma.spot.findFirst({
      where: { id, published: true },
      include: { photos: { orderBy: { position: 'asc' } } },
    });
    if (!spot) throw new NotFoundException('Lieu introuvable.');
    const origin = this.origin(q);
    // Même calcul que PricingService.quote : le prix affiché est celui de l'écran Demander.
    const [route, settings] = await Promise.all([this.routing.route(origin, spot), this.settings.get()]);
    return {
      id: spot.id,
      name: spot.name,
      city: spot.city,
      province: spot.province,
      coverUrl: spot.photos[0] ? spotPhotoUrl(spot.photos[0].file, 800) : '',
      distanceKm: route.distanceKm,
      durationMin: Math.round(route.durationMin ?? (route.distanceKm / FALLBACK_SPEED_KMH) * 60),
      distanceSource: route.source,
      oneWayMinMad: minPriceFor(route.distanceKm, 'ONE_WAY', 'CAR', settings).minPriceMad,
      roundTripMinMad: minPriceFor(route.distanceKm, 'ROUND_TRIP', 'CAR', settings).minPriceMad,
      lat: spot.lat,
      lng: spot.lng,
      crowdNote: spot.crowdNote,
      description: spot.description,
      photos: spot.photos.map((p) => ({ url: spotPhotoUrl(p.file, 1600), credit: p.credit })),
      origin,
    };
  }

  /** Distances de l'origine vers les lieux publiés : un appel OSRM, gardé 10 minutes. */
  private async legs(origin: SpotOriginDto, spots: { id: string; lat: number; lng: number }[]): Promise<Map<string, Leg>> {
    const key = `${origin.lat},${origin.lng}|${this.version}`;
    const hit = this.cache.get(key);
    const now = Date.now();
    if (hit && now - hit.at < CACHE_TTL_MS && spots.every((s) => hit.legs.has(s.id))) return hit.legs;
    const legs = await this.routing.fromOneToMany(origin, spots);
    const map = new Map(spots.map((s, i) => [s.id, legs[i]!]));
    // Une distance estimée (OSRM indisponible) ne doit pas rester 10 minutes en mémoire.
    if (legs.some((l) => l.source === 'estimate')) return map;
    if (this.cache.size > 200) this.cache.clear();
    this.cache.set(key, { at: now, legs: map });
    return map;
  }
}
