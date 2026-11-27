/**
 * Rectangle qui englobe la région Souss-Massa (limites OpenStreetMap). Il déborde un peu sur les
 * régions voisines : la recherche d'adresses filtre aussi sur le nom de la région.
 */
export const SOUSS_MASSA_BOUNDS = { south: 28.31, north: 31.17, west: -10.01, east: -6.35 } as const;

/** Message affiché quand un lieu est hors de la région. */
export const OUT_OF_REGION_MESSAGE = 'SoussDrive fonctionne uniquement dans la région Souss-Massa : choisissez un lieu dans la région.';

export function isInSoussMassaBounds(p: { lat: number; lng: number }): boolean {
  const b = SOUSS_MASSA_BOUNDS;
  return p.lat >= b.south && p.lat <= b.north && p.lng >= b.west && p.lng <= b.east;
}

/**
 * Lieux proposés par défaut dans la région Souss-Massa.
 * Coordonnées approximatives (centre-ville), suffisantes pour estimer la distance
 * et le prix minimum. L'utilisateur peut aussi chercher une adresse précise.
 */
export interface Place {
  id: string;
  name: string;
  region: string;
  lat: number;
  lng: number;
}

export const SOUSS_PLACES: readonly Place[] = [
  { id: 'agadir', name: 'Agadir', region: 'Agadir Ida-Outanane', lat: 30.4278, lng: -9.5981 },
  { id: 'agadir-talborjt', name: 'Agadir, Talborjt', region: 'Agadir Ida-Outanane', lat: 30.4249, lng: -9.5995 },
  { id: 'agadir-universite', name: 'Agadir, Université Ibn Zohr', region: 'Agadir Ida-Outanane', lat: 30.4064, lng: -9.5451 },
  { id: 'agadir-aeroport', name: 'Aéroport Agadir Al Massira', region: 'Inezgane-Aït Melloul', lat: 30.325, lng: -9.4131 },
  { id: 'inezgane', name: 'Inezgane', region: 'Inezgane-Aït Melloul', lat: 30.3553, lng: -9.5368 },
  { id: 'ait-melloul', name: 'Aït Melloul', region: 'Inezgane-Aït Melloul', lat: 30.3342, lng: -9.4972 },
  { id: 'dcheira', name: 'Dcheira El Jihadia', region: 'Inezgane-Aït Melloul', lat: 30.3726, lng: -9.5394 },
  { id: 'aourir', name: 'Aourir', region: 'Agadir Ida-Outanane', lat: 30.492, lng: -9.637 },
  { id: 'taghazout', name: 'Taghazout', region: 'Agadir Ida-Outanane', lat: 30.5436, lng: -9.7094 },
  { id: 'imouzzer', name: 'Imouzzer Ida Outanane', region: 'Agadir Ida-Outanane', lat: 30.672, lng: -9.481 },
  { id: 'taroudant', name: 'Taroudant', region: 'Taroudant', lat: 30.4703, lng: -8.877 },
  { id: 'ouled-teima', name: 'Ouled Teima', region: 'Taroudant', lat: 30.3947, lng: -9.2097 },
  { id: 'aoulouz', name: 'Aoulouz', region: 'Taroudant', lat: 30.6728, lng: -8.1789 },
  { id: 'taliouine', name: 'Taliouine', region: 'Taroudant', lat: 30.5317, lng: -7.9233 },
  { id: 'biougra', name: 'Biougra', region: 'Chtouka-Aït Baha', lat: 30.2147, lng: -9.3711 },
  { id: 'ait-baha', name: 'Aït Baha', region: 'Chtouka-Aït Baha', lat: 30.07, lng: -9.153 },
  { id: 'massa', name: 'Massa', region: 'Chtouka-Aït Baha', lat: 30.0006, lng: -9.6597 },
  { id: 'tiznit', name: 'Tiznit', region: 'Tiznit', lat: 29.6974, lng: -9.7316 },
  { id: 'tata', name: 'Tata', region: 'Tata', lat: 29.7425, lng: -7.9733 },
  { id: 'tafraout', name: 'Tafraout', region: 'Tiznit', lat: 29.7208, lng: -8.975 },
];

/** Recherche insensible à la casse et aux accents. */
export function searchPlaces(query: string, places: readonly Place[] = SOUSS_PLACES): Place[] {
  const norm = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .trim();
  const q = norm(query);
  if (!q) return [...places];
  return places.filter((p) => norm(p.name).includes(q) || norm(p.region).includes(q));
}
