import { Injectable, Logger } from '@nestjs/common';
import { haversineKm, SOUSS_PLACES, type PlaceResultDto } from '@soussdrive/shared';

const NOMINATIM = 'https://nominatim.openstreetmap.org';
/** Nominatim demande un User-Agent qui identifie l'application, et au plus 1 requête par seconde. */
const USER_AGENT = 'SoussDrive/0.1 (projet etudiant de covoiturage)';
const MIN_INTERVAL_MS = 1100;

type NominatimPlace = {
  lat: string;
  lon: string;
  name?: string;
  display_name: string;
  address?: Record<string, string>;
};

/**
 * Recherche d'adresses et nom d'un point touché sur la carte (géocodage OpenStreetMap / Nominatim).
 * Les appels passent par l'API pour respecter la politique d'usage de Nominatim (file d'attente + cache).
 */
@Injectable()
export class GeoService {
  private readonly logger = new Logger(GeoService.name);
  private readonly cache = new Map<string, unknown>();
  private queue: Promise<unknown> = Promise.resolve();
  private last = 0;

  /** Exécute les appels Nominatim l'un après l'autre, espacés d'au moins une seconde. */
  private throttled<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(async () => {
      const wait = this.last + MIN_INTERVAL_MS - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      this.last = Date.now();
      return fn();
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async get<T>(path: string): Promise<T | null> {
    const cached = this.cache.get(path);
    if (cached) return cached as T;
    try {
      const body = await this.throttled(async () => {
        const res = await fetch(`${NOMINATIM}${path}`, {
          headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'fr' },
          signal: AbortSignal.timeout(5000),
        });
        return res.ok ? ((await res.json()) as T) : null;
      });
      if (body) {
        if (this.cache.size > 2000) this.cache.clear();
        this.cache.set(path, body);
      }
      return body;
    } catch (err) {
      this.logger.warn(`Nominatim indisponible : ${(err as Error).message}`);
      return null;
    }
  }

  /** Nom court d'un lieu : « Rue X, Quartier, Ville » sans le pays ni le code postal. */
  private label(p: NominatimPlace): { label: string; detail: string | null } {
    const a = p.address ?? {};
    const street = [a.house_number, a.road].filter(Boolean).join(' ');
    const area = a.neighbourhood ?? a.suburb ?? a.quarter ?? a.hamlet;
    const city = a.city ?? a.town ?? a.village ?? a.municipality ?? a.county;
    const main = p.name || street || area || city || p.display_name.split(',')[0]!;
    const rest = [street && street !== main ? street : null, area !== main ? area : null, city !== main ? city : null]
      .filter(Boolean)
      .join(', ');
    return { label: main, detail: rest || null };
  }

  /** Nom du lieu le plus proche parmi les villes connues, si Nominatim ne répond pas. */
  private nearestKnown(lat: number, lng: number): PlaceResultDto {
    const nearest = [...SOUSS_PLACES].sort(
      (x, y) => haversineKm({ lat, lng }, x) - haversineKm({ lat, lng }, y),
    )[0]!;
    const km = haversineKm({ lat, lng }, nearest);
    return {
      label: km < 1 ? nearest.name : `Près de ${nearest.name}`,
      detail: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      lat,
      lng,
    };
  }

  async reverse(lat: number, lng: number): Promise<PlaceResultDto> {
    const body = await this.get<NominatimPlace & { error?: string }>(
      `/reverse?format=jsonv2&addressdetails=1&zoom=18&lat=${lat.toFixed(5)}&lon=${lng.toFixed(5)}`,
    );
    if (!body || body.error) return this.nearestKnown(lat, lng);
    return { ...this.label(body), lat, lng };
  }

  /** Recherche limitée au Maroc. */
  async search(q: string): Promise<PlaceResultDto[]> {
    const body = await this.get<NominatimPlace[]>(
      `/search?format=jsonv2&addressdetails=1&countrycodes=ma&limit=8&q=${encodeURIComponent(q)}`,
    );
    return (body ?? []).map((p) => ({ ...this.label(p), lat: Number(p.lat), lng: Number(p.lon) }));
  }
}
