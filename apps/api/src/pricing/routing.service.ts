import { Injectable, Logger } from '@nestjs/common';
import { estimateRoadKm, type LatLng } from '@soussdrive/shared';
import { config } from '../config.js';

export interface RouteDistance {
  distanceKm: number;
  source: 'route' | 'estimate';
}

/**
 * Distance routière via OSRM (données OpenStreetMap, sans clé API).
 * Si le service est lent ou indisponible, on retombe sur une estimation à partir de la ligne droite.
 */
@Injectable()
export class RoutingService {
  private readonly logger = new Logger(RoutingService.name);
  private readonly cache = new Map<string, RouteDistance>();

  async distance(a: LatLng, b: LatLng): Promise<RouteDistance> {
    const key = [a.lat, a.lng, b.lat, b.lng].map((n) => n.toFixed(4)).join(',');
    const cached = this.cache.get(key);
    if (cached) return cached;

    let result: RouteDistance = { distanceKm: estimateRoadKm(a, b), source: 'estimate' };
    try {
      const url = `${config.osrmUrl}/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=false`;
      const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
      if (res.ok) {
        const body = (await res.json()) as { code?: string; routes?: { distance: number }[] };
        const meters = body.routes?.[0]?.distance;
        if (body.code === 'Ok' && typeof meters === 'number') {
          result = { distanceKm: Math.round(meters / 10) / 100, source: 'route' };
        }
      }
    } catch (err) {
      this.logger.warn(`OSRM indisponible, distance estimée : ${(err as Error).message}`);
    }
    if (this.cache.size > 2000) this.cache.clear();
    this.cache.set(key, result);
    return result;
  }
}
