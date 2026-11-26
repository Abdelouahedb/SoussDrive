import { Injectable, Logger } from '@nestjs/common';
import { estimateRoadKm, haversineKm, type LatLng, type RouteDto } from '@soussdrive/shared';
import { config } from '../config.js';

export interface RouteDistance {
  distanceKm: number;
  source: 'route' | 'estimate';
}

export interface Leg {
  distanceKm: number;
  durationMin: number | null;
  source: 'route' | 'estimate';
}

/** Vitesse moyenne utilisée pour estimer une durée quand OSRM ne répond pas (km/h). */
const FALLBACK_SPEED_KMH = 50;
const round2 = (n: number) => Math.round(n * 100) / 100;
const key = (...pts: LatLng[]) => pts.map((p) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`).join(';');

/**
 * Distances et itinéraires routiers via OSRM (données OpenStreetMap, sans clé API).
 * Si le service est lent ou indisponible, on retombe sur une estimation à partir de la ligne droite.
 */
@Injectable()
export class RoutingService {
  private readonly logger = new Logger(RoutingService.name);
  private readonly routeCache = new Map<string, RouteDto>();

  private async osrm<T>(path: string): Promise<T | null> {
    try {
      const res = await fetch(`${config.osrmUrl}${path}`, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) return null;
      const body = (await res.json()) as T & { code?: string };
      return body.code === 'Ok' ? body : null;
    } catch (err) {
      this.logger.warn(`OSRM indisponible : ${(err as Error).message}`);
      return null;
    }
  }

  /** Itinéraire complet (distance, durée, tracé) entre deux points. */
  async route(a: LatLng, b: LatLng): Promise<RouteDto> {
    const k = key(a, b);
    const cached = this.routeCache.get(k);
    if (cached) return cached;

    type OsrmRoute = { routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[] };
    const body = await this.osrm<OsrmRoute>(
      `/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=simplified&geometries=geojson`,
    );
    const r = body?.routes?.[0];
    let result: RouteDto;
    if (r) {
      result = {
        distanceKm: round2(r.distance / 1000),
        durationMin: Math.round(r.duration / 60),
        // OSRM renvoie [lng, lat] ; la carte attend [lat, lng].
        coordinates: r.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
        source: 'route',
      };
    } else {
      const km = estimateRoadKm(a, b);
      result = { distanceKm: km, durationMin: Math.round((km / FALLBACK_SPEED_KMH) * 60), coordinates: [], source: 'estimate' };
    }
    if (this.routeCache.size > 1000) this.routeCache.clear();
    this.routeCache.set(k, result);
    return result;
  }

  /** Distance routière seule (utilisée pour le prix minimum). */
  async distance(a: LatLng, b: LatLng): Promise<RouteDistance> {
    const r = await this.route(a, b);
    return { distanceKm: r.distanceKm, source: r.source };
  }

  /**
   * Distances depuis un point vers plusieurs destinations, en un seul appel OSRM (service « table »).
   * Sert à afficher « À 3,4 km de vous » sur chaque demande du fil conducteur.
   */
  async fromOneToMany(from: LatLng, to: LatLng[]): Promise<Leg[]> {
    if (!to.length) return [];
    const coords = [from, ...to].map((p) => `${p.lng},${p.lat}`).join(';');
    const dest = to.map((_, i) => i + 1).join(';');
    type OsrmTable = { distances?: (number | null)[][]; durations?: (number | null)[][] };
    const body = await this.osrm<OsrmTable>(
      `/table/v1/driving/${coords}?sources=0&destinations=${dest}&annotations=distance,duration`,
    );
    return to.map((p, i) => {
      const d = body?.distances?.[0]?.[i];
      const t = body?.durations?.[0]?.[i];
      if (typeof d === 'number') {
        return { distanceKm: round2(d / 1000), durationMin: typeof t === 'number' ? Math.round(t / 60) : null, source: 'route' };
      }
      const km = estimateRoadKm(from, p);
      return { distanceKm: km, durationMin: Math.round((km / FALLBACK_SPEED_KMH) * 60), source: 'estimate' };
    });
  }

  /** Durée et distance entre deux points sans tracé ; à vol d'oiseau si très proches (< 50 m). */
  async leg(a: LatLng, b: LatLng): Promise<Leg> {
    if (haversineKm(a, b) < 0.05) return { distanceKm: 0, durationMin: 0, source: 'route' };
    const r = await this.route(a, b);
    return { distanceKm: r.distanceKm, durationMin: r.durationMin, source: r.source };
  }
}
