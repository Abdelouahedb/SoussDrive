import { splitFare } from './pricing.js';

/** Dirhams → centimes (entier), arrondi au centime le plus proche. */
export function toCentimes(mad: number): number {
  return Math.round(mad * 100);
}

/** Centimes → dirhams. */
export function fromCentimes(centimes: number): number {
  return centimes / 100;
}

/** Solde minimum (en centimes) exigé pour accepter une course : sa commission. */
export function requiredBalanceCentimes(priceMad: number, commissionRate: number): number {
  return toCentimes(splitFare(priceMad, commissionRate).commissionMad);
}
