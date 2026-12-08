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

/** Solde prépayé du conducteur (montants en dirhams entiers pour les recharges). */
export const TOPUP_MIN_MAD = 20;
export const TOPUP_MAX_MAD = 1000;
export const TOPUP_PRESETS_MAD = [50, 100, 200] as const;
/** En dessous de ce solde, l'app prévient le conducteur de recharger. */
export const LOW_BALANCE_MAD = 20;
/** Montant maximum d'un ajustement manuel par l'administrateur. */
export const ADJUST_MAX_MAD = 5000;

/** Excursion aller-retour : le retour est demandé au plus tôt 30 min après l'arrivée prévue sur place. */
export const RETURN_MIN_ON_SITE_MIN = 30;
/** ... et au plus tard 14 h après l'heure de départ. */
export const RETURN_MAX_AFTER_MIN = 14 * 60;
/** Temps sur place proposé par défaut (3 h). */
export const DEFAULT_ON_SITE_MIN = 180;
/** Rappel au conducteur 45 min avant l'heure du retour. */
export const DRIVER_REMINDER_BEFORE_MIN = 45;
/** Rappel au client 30 min avant l'heure du retour. */
export const CLIENT_REMINDER_BEFORE_MIN = 30;
/** Pendant l'attente, la position du conducteur n'est visible du client que 30 min avant le retour. */
export const RETURN_LOCATION_VISIBLE_BEFORE_MIN = 30;
