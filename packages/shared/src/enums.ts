/**
 * Valeurs d'énumération partagées. Elles reprennent exactement les enums Prisma
 * de l'API afin que l'application mobile et le serveur parlent le même langage.
 */

export const Role = { CLIENT: 'CLIENT', DRIVER: 'DRIVER', ADMIN: 'ADMIN' } as const;
export type Role = (typeof Role)[keyof typeof Role];

export const VehicleType = { CAR: 'CAR', MOTO: 'MOTO' } as const;
export type VehicleType = (typeof VehicleType)[keyof typeof VehicleType];

/**
 * Cycle de vie d'une demande de course :
 * OPEN → MATCHED → IN_PROGRESS → COMPLETED → CONFIRMED
 * OPEN | MATCHED → CANCELLED (annulée par le client)
 * OPEN | MATCHED → EXPIRED (date de départ dépassée sans course, voir rules.ts)
 */
export const RequestStatus = {
  OPEN: 'OPEN',
  MATCHED: 'MATCHED',
  IN_PROGRESS: 'IN_PROGRESS',
  COMPLETED: 'COMPLETED',
  CONFIRMED: 'CONFIRMED',
  CANCELLED: 'CANCELLED',
  EXPIRED: 'EXPIRED',
} as const;
export type RequestStatus = (typeof RequestStatus)[keyof typeof RequestStatus];

/**
 * PENDING  : le conducteur a répondu, le client n'a pas encore choisi
 * ACCEPTED : le client a accepté cette offre
 * DECLINED : le client a refusé cette offre
 * WITHDRAWN: le conducteur a retiré son offre
 * CLOSED   : une autre offre a été acceptée ou la demande a été annulée
 */
export const OfferStatus = {
  PENDING: 'PENDING',
  ACCEPTED: 'ACCEPTED',
  DECLINED: 'DECLINED',
  WITHDRAWN: 'WITHDRAWN',
  CLOSED: 'CLOSED',
} as const;
export type OfferStatus = (typeof OfferStatus)[keyof typeof OfferStatus];

export const LicenseStatus = {
  NONE: 'NONE',
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
} as const;
export type LicenseStatus = (typeof LicenseStatus)[keyof typeof LicenseStatus];

/** Aller simple, ou excursion aller-retour : le conducteur attend sur place puis ramène le client. */
export const TripType = { ONE_WAY: 'ONE_WAY', ROUND_TRIP: 'ROUND_TRIP' } as const;
export type TripType = (typeof TripType)[keyof typeof TripType];

export const CommissionStatus = { DUE: 'DUE', PAID: 'PAID' } as const;
export type CommissionStatus = (typeof CommissionStatus)[keyof typeof CommissionStatus];

/** Libellés affichés à l'utilisateur. */
export const requestStatusLabel: Record<RequestStatus, string> = {
  OPEN: 'En attente de conducteur',
  MATCHED: 'Conducteur confirmé',
  IN_PROGRESS: 'Course en cours',
  COMPLETED: 'Arrivée à confirmer',
  CONFIRMED: 'Course terminée',
  CANCELLED: 'Annulée',
  EXPIRED: 'Expirée',
};

export const tripTypeLabel: Record<TripType, string> = {
  ONE_WAY: 'Aller simple',
  ROUND_TRIP: 'Aller-retour',
};

export const offerStatusLabel: Record<OfferStatus, string> = {
  PENDING: 'En attente de réponse',
  ACCEPTED: 'Acceptée',
  DECLINED: 'Refusée',
  WITHDRAWN: 'Retirée',
  CLOSED: 'Fermée',
};

export const vehicleTypeLabel: Record<VehicleType, string> = {
  CAR: 'Voiture',
  MOTO: 'Moto',
};

export const licenseStatusLabel: Record<LicenseStatus, string> = {
  NONE: 'Permis non envoyé',
  PENDING: 'Permis en cours de vérification',
  APPROVED: 'Permis vérifié',
  REJECTED: 'Permis refusé',
};

/**
 * Résultat de la comparaison des visages, enregistré avec le dossier du permis.
 * Un selfie sans visage ou avec plusieurs personnes est refusé avant l'enregistrement.
 */
export const FaceCheck = {
  COMPUTED: 'COMPUTED',
  NO_FACE_ON_LICENSE: 'NO_FACE_ON_LICENSE',
  UNAVAILABLE: 'UNAVAILABLE',
} as const;
export type FaceCheck = (typeof FaceCheck)[keyof typeof FaceCheck];

/** Motif choisi par l'admin quand il refuse un permis ; le conducteur le voit dans son profil. */
export const LicenseRejectReason = {
  BLURRY: 'BLURRY',
  FACE_MISMATCH: 'FACE_MISMATCH',
  INVALID_LICENSE: 'INVALID_LICENSE',
} as const;
export type LicenseRejectReason = (typeof LicenseRejectReason)[keyof typeof LicenseRejectReason];

export const licenseRejectReasonLabel: Record<LicenseRejectReason, string> = {
  BLURRY: 'Photo floue ou illisible',
  FACE_MISMATCH: 'Le visage ne correspond pas',
  INVALID_LICENSE: 'Permis non valable',
};

/** Statuts dans lesquels client et conducteur peuvent se contacter. */
export const CONTACT_STATUSES: readonly RequestStatus[] = [
  RequestStatus.MATCHED,
  RequestStatus.IN_PROGRESS,
  RequestStatus.COMPLETED,
];

export const WalletEntryKind = {
  TOPUP: 'TOPUP',
  COMMISSION: 'COMMISSION',
  ADMIN_CREDIT: 'ADMIN_CREDIT',
  ADMIN_DEBIT: 'ADMIN_DEBIT',
  OPENING: 'OPENING',
} as const;
export type WalletEntryKind = (typeof WalletEntryKind)[keyof typeof WalletEntryKind];

export const walletEntryKindLabel: Record<WalletEntryKind, string> = {
  TOPUP: 'Recharge',
  COMMISSION: 'Commission',
  ADMIN_CREDIT: 'Crédit SoussDrive',
  ADMIN_DEBIT: 'Débit SoussDrive',
  OPENING: 'Commissions impayées avant le solde prépayé',
};
