import { z } from 'zod';

/** Provinces de la région Souss-Massa, pour classer les lieux à découvrir. */
export const SOUSS_PROVINCES = ['Agadir Ida-Outanane', 'Inezgane-Aït Melloul', 'Chtouka-Aït Baha', 'Taroudant', 'Tiznit', 'Tata'] as const;

/** Point de départ des distances quand la position du client est inconnue ou hors de la région. */
export const DEFAULT_ORIGIN = { label: 'Agadir (centre)', lat: 30.4278, lng: -9.5981 } as const;

export const spotsQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  sort: z.enum(['popular', 'near']).default('popular'),
});
export type SpotsQuery = z.output<typeof spotsQuerySchema>;

export interface SpotOriginDto {
  lat: number;
  lng: number;
  isDefault: boolean;
}

export interface SpotCardDto {
  id: string;
  name: string;
  city: string;
  province: string;
  /** Chemin relatif à l'API, par exemple /spots/photos/<uuid>-800.jpg. */
  coverUrl: string;
  distanceKm: number;
  durationMin: number;
  distanceSource: 'route' | 'estimate';
  /** Prix minimum d'un aller simple en voiture. */
  oneWayMinMad: number;
}

export interface SpotListDto {
  origin: SpotOriginDto;
  spots: SpotCardDto[];
}

export interface SpotDetailDto extends SpotCardDto {
  lat: number;
  lng: number;
  crowdNote: string;
  description: string;
  photos: { url: string; credit: string | null }[];
  roundTripMinMad: number;
  origin: SpotOriginDto;
}
