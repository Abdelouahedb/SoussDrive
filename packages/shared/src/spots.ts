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

const spotText = (min: number, max: number) => z.string().trim().min(min).max(max);

/** Lieu saisi par l'administrateur ; masqué tant qu'il n'est pas publié. */
const spotFields = z.object({
  name: spotText(2, 60),
  city: spotText(2, 60),
  province: z.enum(SOUSS_PROVINCES),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  crowdNote: spotText(10, 160),
  description: spotText(20, 600),
  published: z.boolean(),
});

export const spotInputSchema = spotFields.extend({ published: z.boolean().default(false) });
export type SpotInput = z.output<typeof spotInputSchema>;

/** Sans valeur par défaut : un champ absent ne change pas (publié reste publié). */
export const spotUpdateSchema = spotFields.partial();
export type SpotUpdate = z.output<typeof spotUpdateSchema>;

/** Liste complète des identifiants, dans le nouvel ordre. */
export const idOrderSchema = z.object({ ids: z.array(z.uuid()).min(1).max(100) });

export const photoCreditSchema = z.object({ credit: z.string().trim().max(200).optional() });

export interface AdminSpotDto {
  id: string;
  name: string;
  city: string;
  province: string;
  lat: number;
  lng: number;
  crowdNote: string;
  description: string;
  rank: number;
  published: boolean;
  /** Dans l'ordre d'affichage : la première est la couverture. `url` est la version 800 px. */
  photos: { id: string; url: string; credit: string | null; position: number }[];
  updatedAt: string;
}
