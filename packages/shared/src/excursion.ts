import { RequestStatus, TripType } from './enums.js';
import { FALLBACK_SPEED_KMH } from './pricing.js';
import {
  DEFAULT_ON_SITE_MIN,
  RETURN_LOCATION_VISIBLE_BEFORE_MIN,
  RETURN_MAX_AFTER_MIN,
  RETURN_MIN_ON_SITE_MIN,
} from './rules.js';

/**
 * Règles de l'excursion aller-retour, partagées par l'API (qui les applique) et l'app (qui les affiche).
 */

export type ExcursionRide = {
  status: RequestStatus;
  tripType: TripType;
  departureAt: Date | string;
  returnAt: Date | string | null;
  arrivedAt: Date | string | null;
  returnStartedAt: Date | string | null;
  /** Durée d'un trajet simple, en minutes entières ; null si inconnue. */
  durationMin: number | null;
  /** Distance d'un trajet simple. */
  distanceKm: number;
};

export type ExcursionStep = 'outbound' | 'atSpot' | 'return';
export type DriverTarget = 'pickup' | 'destination' | 'returnPickup' | 'home';

const MIN = 60_000;
const QUARTER_HOUR_MS = 15 * MIN;
/** Marge avant le départ pendant laquelle le conducteur est considéré comme occupé. */
const BUSY_BEFORE_MIN = 60;

const ms = (d: Date | string) => new Date(d).getTime();

/** Durée d'un trajet simple : la durée connue, sinon estimée à vitesse moyenne. */
export function estimatedDurationMin(r: Pick<ExcursionRide, 'durationMin' | 'distanceKm'>): number {
  return r.durationMin ?? Math.round((r.distanceKm / FALLBACK_SPEED_KMH) * 60);
}

/** Heures de retour permises : après l'arrivée plus un temps minimal sur place, et au plus tard 14 h après le départ. */
export function returnWindow(departureAt: Date | string, durationMin: number): { earliest: Date; latest: Date } {
  const dep = ms(departureAt);
  return {
    earliest: new Date(dep + (durationMin + RETURN_MIN_ON_SITE_MIN) * MIN),
    latest: new Date(dep + RETURN_MAX_AFTER_MIN * MIN),
  };
}

/** Retour proposé : 3 h après l'arrivée, arrondi au quart d'heure supérieur, ramené dans la fenêtre. */
export function defaultReturnAt(departureAt: Date | string, durationMin: number): Date {
  const { earliest, latest } = returnWindow(departureAt, durationMin);
  const wanted = ms(departureAt) + (durationMin + DEFAULT_ON_SITE_MIN) * MIN;
  const rounded = Math.ceil(wanted / QUARTER_HOUR_MS) * QUARTER_HOUR_MS;
  return new Date(Math.min(Math.max(rounded, earliest.getTime()), latest.getTime()));
}

/** Étape d'une excursion en cours ; null pour un aller simple ou une course qui n'est pas en cours. */
export function excursionStep(
  r: Pick<ExcursionRide, 'status' | 'tripType' | 'arrivedAt' | 'returnStartedAt'>,
): ExcursionStep | null {
  if (r.tripType !== TripType.ROUND_TRIP || r.status !== RequestStatus.IN_PROGRESS) return null;
  if (r.returnStartedAt) return 'return';
  if (r.arrivedAt) return 'atSpot';
  return 'outbound';
}

/** Lieu que le conducteur doit rejoindre. */
export function driverTarget(
  r: Pick<ExcursionRide, 'status' | 'tripType' | 'arrivedAt' | 'returnStartedAt'>,
): DriverTarget {
  if (r.status !== RequestStatus.IN_PROGRESS) return 'pickup';
  switch (excursionStep(r)) {
    case 'atSpot':
      return 'returnPickup';
    case 'return':
      return 'home';
    default:
      return 'destination';
  }
}

/** Pendant l'attente sur place, le client ne voit le conducteur que peu avant l'heure du retour. */
export function locationVisibleToClient(
  r: Pick<ExcursionRide, 'status' | 'tripType' | 'arrivedAt' | 'returnStartedAt' | 'returnAt'>,
  now: Date,
): boolean {
  if (excursionStep(r) !== 'atSpot' || !r.returnAt) return true;
  return now.getTime() >= ms(r.returnAt) - RETURN_LOCATION_VISIBLE_BEFORE_MIN * MIN;
}

/** Plage pendant laquelle le conducteur est pris : 1 h avant le départ jusqu'à l'arrivée (ou au retour à la maison). */
export function busyWindow(
  r: Pick<ExcursionRide, 'departureAt' | 'tripType' | 'returnAt' | 'durationMin' | 'distanceKm'>,
): { start: Date; end: Date } {
  const dep = ms(r.departureAt);
  const duration = estimatedDurationMin(r) * MIN;
  const end =
    r.tripType === TripType.ROUND_TRIP && r.returnAt ? ms(r.returnAt) + duration : dep + duration;
  return { start: new Date(dep - BUSY_BEFORE_MIN * MIN), end: new Date(end) };
}

type BusyRide = Parameters<typeof busyWindow>[0];

/** Deux courses se chevauchent-elles alors que l'une au moins est une excursion ? */
export function conflictsWithExcursion(a: BusyRide, b: BusyRide): boolean {
  if (a.tripType !== TripType.ROUND_TRIP && b.tripType !== TripType.ROUND_TRIP) return false;
  const wa = busyWindow(a);
  const wb = busyWindow(b);
  return wa.start < wb.end && wb.start < wa.end;
}
