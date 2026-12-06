import type { TripType, VehicleType } from './enums.js';

/**
 * Paramètres tarifaires modifiables par l'administrateur.
 * Les prix des carburants au Maroc changent souvent : ils ne sont jamais codés en dur dans l'app.
 */
export interface PricingSettings {
  /** Prix du gasoil en dirhams par litre (voitures). */
  dieselPriceMad: number;
  /** Prix de l'essence en dirhams par litre (motos). */
  gasolinePriceMad: number;
  /** Consommation moyenne d'une voiture, en litres pour 100 km. */
  carConsumptionL100: number;
  /** Consommation moyenne d'une moto, en litres pour 100 km. */
  motoConsumptionL100: number;
  /**
   * Coefficient appliqué au coût du carburant pour que le conducteur gagne au moins
   * quelque chose (usure, temps). 1.3 = coût du carburant + 30 %.
   */
  driverMarginFactor: number;
  /** Prix plancher d'une course en voiture, en dirhams. */
  carBaseFareMad: number;
  /** Prix plancher d'une course en moto, en dirhams. */
  motoBaseFareMad: number;
  /** Part prélevée par SoussDrive sur chaque course terminée (0.1 = 10 %). */
  commissionRate: number;
}

export const DEFAULT_PRICING: PricingSettings = {
  dieselPriceMad: 11.5,
  gasolinePriceMad: 13.5,
  carConsumptionL100: 6.5,
  motoConsumptionL100: 3,
  driverMarginFactor: 1.3,
  carBaseFareMad: 10,
  motoBaseFareMad: 5,
  commissionRate: 0.1,
};

export interface MinPriceBreakdown {
  distanceKm: number;
  litres: number;
  fuelPriceMad: number;
  fuelCostMad: number;
  minPriceMad: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Prix minimum d'une course :
 *   coût carburant = distance × consommation / 100 × prix du litre
 *   prix minimum   = max(prix plancher, arrondi supérieur(coût carburant × coefficient))
 *
 * Le prix ne dépend pas du nombre de places : le carburant consommé est le même.
 * Le client peut toujours proposer plus, jamais moins.
 */
export function computeMinPrice(
  distanceKm: number,
  vehicleType: VehicleType,
  s: PricingSettings,
): MinPriceBreakdown {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) {
    throw new RangeError('La distance doit être un nombre positif.');
  }
  const isCar = vehicleType === 'CAR';
  const consumption = isCar ? s.carConsumptionL100 : s.motoConsumptionL100;
  const fuelPriceMad = isCar ? s.dieselPriceMad : s.gasolinePriceMad;
  const baseFare = isCar ? s.carBaseFareMad : s.motoBaseFareMad;

  const litres = (distanceKm * consumption) / 100;
  const fuelCostMad = litres * fuelPriceMad;
  const minPriceMad = Math.max(baseFare, Math.ceil(fuelCostMad * s.driverMarginFactor));

  return {
    distanceKm: round2(distanceKm),
    litres: round2(litres),
    fuelPriceMad,
    fuelCostMad: round2(fuelCostMad),
    minPriceMad,
  };
}

/** Nombre de trajets facturés : un aller-retour compte deux fois la distance. */
export const TRIP_LEGS: Record<TripType, 1 | 2> = { ONE_WAY: 1, ROUND_TRIP: 2 };

/** Prix minimum d'une course ; `distanceKm` est la distance d'un trajet simple. */
export function minPriceFor(
  distanceKm: number,
  tripType: TripType,
  vehicleType: VehicleType,
  s: PricingSettings,
): MinPriceBreakdown {
  return computeMinPrice(distanceKm * TRIP_LEGS[tripType], vehicleType, s);
}

/** Vitesse moyenne utilisée pour estimer une durée quand OSRM ne répond pas (km/h). */
export const FALLBACK_SPEED_KMH = 50;

/** Commission SoussDrive et gain net du conducteur pour un prix final donné. */
export function splitFare(finalPriceMad: number, commissionRate: number) {
  const commissionMad = round2(finalPriceMad * commissionRate);
  return { commissionMad, driverEarningMad: round2(finalPriceMad - commissionMad) };
}

export interface LatLng {
  lat: number;
  lng: number;
}

/** Distance à vol d'oiseau (formule de haversine), en kilomètres. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Estimation de la distance routière quand le service d'itinéraire (OSRM) ne répond pas :
 * les routes sont en moyenne ~30 % plus longues que la ligne droite.
 */
export const ROAD_DETOUR_FACTOR = 1.3;
export function estimateRoadKm(a: LatLng, b: LatLng): number {
  return round2(haversineKm(a, b) * ROAD_DETOUR_FACTOR);
}

/** Nombre de places maximum selon le véhicule. */
export const MAX_SEATS: Record<VehicleType, number> = { CAR: 4, MOTO: 1 };
