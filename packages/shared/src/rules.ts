import { RequestStatus } from './enums.js';

/**
 * Règles de temps d'une course, partagées par l'API (qui les applique) et l'app (qui les explique).
 */

/** Une demande sans conducteur expire 1 h après l'heure de départ prévue. */
export const OPEN_EXPIRES_AFTER_MIN = 60;
/** Une course acceptée mais jamais démarrée expire 6 h après l'heure de départ. */
export const MATCHED_EXPIRES_AFTER_MIN = 6 * 60;
/** Sans réponse du client, l'arrivée signalée par le conducteur est confirmée au bout de 24 h. */
export const AUTO_CONFIRM_AFTER_MIN = 24 * 60;
/** Le conducteur peut démarrer la course au plus tôt 1 h avant l'heure de départ. */
export const START_EARLY_MIN = 60;

const MIN = 60_000;

/** Statuts terminés : la course n'évoluera plus. */
export const CLOSED_STATUSES: readonly RequestStatus[] = [
  RequestStatus.CONFIRMED,
  RequestStatus.CANCELLED,
  RequestStatus.EXPIRED,
];

/** Moment à partir duquel le conducteur peut démarrer la course. */
export function startAllowedFrom(departureAt: Date | string): Date {
  return new Date(new Date(departureAt).getTime() - START_EARLY_MIN * MIN);
}

export function canStartRide(departureAt: Date | string, now: Date = new Date()): boolean {
  return now >= startAllowedFrom(departureAt);
}

/** Dates limites à partir desquelles le nettoyage automatique agit (voir l'API). */
export function expiryCutoffs(now: Date = new Date()) {
  return {
    /** Demandes OPEN dont le départ est antérieur à cette date : expirées. */
    openDepartedBefore: new Date(now.getTime() - OPEN_EXPIRES_AFTER_MIN * MIN),
    /** Courses MATCHED dont le départ est antérieur à cette date : expirées. */
    matchedDepartedBefore: new Date(now.getTime() - MATCHED_EXPIRES_AFTER_MIN * MIN),
    /** Courses COMPLETED terminées avant cette date : confirmées automatiquement. */
    completedBefore: new Date(now.getTime() - AUTO_CONFIRM_AFTER_MIN * MIN),
  };
}
