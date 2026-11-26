/**
 * Mise en forme des adresses OpenStreetMap (Nominatim).
 * Au Maroc, les noms OSM mêlent souvent trois écritures : « Talborjt ⵜⴰⵍⴱⵔⵊⵜ تالبرجت ».
 * On garde la partie en lettres latines quand elle existe, pour un libellé court et lisible.
 */

export type NominatimAddress = Record<string, string | undefined>;

export interface NominatimPlace {
  lat: string;
  lon: string;
  name?: string;
  display_name: string;
  address?: NominatimAddress;
}

/** Longueur maximale d'un libellé de lieu (même limite que le schéma de la demande). */
export const MAX_LABEL = 120;

const NON_LATIN = /[؀-ۿݐ-ݿⴰ-⵿]/;

/** Garde les mots en écriture latine ; si le nom n'existe qu'en arabe ou en tifinagh, on le garde tel quel. */
export function latinOnly(s: string | undefined | null): string | undefined {
  if (!s) return undefined;
  const kept = s
    .split(/\s+/)
    .filter((w) => !NON_LATIN.test(w))
    .join(' ')
    .replace(/\s+([,)])/g, '$1')
    .replace(/[\s,-]+$/, '')
    .trim();
  return kept || s.trim();
}

function clip(s: string) {
  return s.length <= MAX_LABEL ? s : `${s.slice(0, MAX_LABEL - 1).trimEnd()}…`;
}

/**
 * Libellés d'un lieu :
 * - `full`  : adresse détaillée, par ex. « Café Atlas, 12 Rue Habbous, Talborjt, Agadir 80005 » ;
 * - `short` : nom principal (lieu, rue, quartier ou ville) ;
 * - `area`  : quartier et ville, pour une deuxième ligne.
 */
export function formatPlace(p: NominatimPlace): { full: string; short: string; area: string | null } {
  const a = p.address ?? {};
  const road = latinOnly(a.road ?? a.pedestrian ?? a.footway ?? a.path);
  const street = [a.house_number, road].filter(Boolean).join(' ') || undefined;
  const area = latinOnly(a.neighbourhood ?? a.suburb ?? a.quarter ?? a.residential ?? a.hamlet);
  const city = latinOnly(a.city ?? a.town ?? a.village ?? a.municipality);
  const fallbackCity = city ?? latinOnly(a.county);
  const name = latinOnly(p.name);
  // Le nom d'un lieu (café, école…) seulement s'il ajoute une information.
  const poi = name && name !== road && name !== area && name !== city ? name : undefined;

  const cityWithCode = fallbackCity ? [fallbackCity, a.postcode].filter(Boolean).join(' ') : undefined;
  const parts = [poi, street, area, cityWithCode].filter((x, i, arr): x is string => !!x && arr.indexOf(x) === i);
  const firstOfDisplay = latinOnly(p.display_name.split(',')[0]) ?? p.display_name;
  const full = parts.length ? parts.join(', ') : firstOfDisplay;

  return {
    full: clip(full),
    short: clip(poi ?? street ?? area ?? fallbackCity ?? firstOfDisplay),
    area: [area, fallbackCity].filter(Boolean).join(', ') || null,
  };
}

/** Vrai si l'adresse OSM est dans la région Souss-Massa (champ « state », toutes écritures confondues). */
export function isSoussMassa(p: NominatimPlace): boolean {
  const state = p.address?.state ?? '';
  return /souss[\s-]*massa/i.test(state);
}
