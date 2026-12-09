import type {
  CommissionStatus,
  FaceCheck,
  LicenseRejectReason,
  LicenseStatus,
  OfferStatus,
  RequestStatus,
  Role,
  TripType,
  VehicleType,
  WalletEntryKind,
} from './enums.js';
import type { MinPriceBreakdown } from './pricing.js';

/** Formes des réponses JSON de l'API (les dates arrivent en chaînes ISO). */

export interface VehicleDto {
  type: VehicleType;
  model: string;
  plate: string;
  seats: number;
}

export interface PublicUserDto {
  id: string;
  fullName: string;
  role: Role;
  ratingAvg: number;
  ratingCount: number;
  /** Badge « E-mail vérifié » : l'utilisateur a confirmé son adresse avec le code reçu. */
  emailVerified: boolean;
  vehicle: VehicleDto | null;
  licenseStatus: LicenseStatus | null;
}

export interface MeDto extends PublicUserDto {
  phone: string;
  email: string | null;
  isActive: boolean;
  createdAt: string;
  /** Motif du dernier refus du permis, visible seulement par le conducteur ; null sinon. */
  licenseRejectReason: LicenseRejectReason | null;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: MeDto;
}

export interface QuoteDto extends MinPriceBreakdown {
  /** `distanceKm` (hérité) est la distance d'un trajet simple ; `totalKm` est la distance facturée. */
  tripType: TripType;
  totalKm: number;
  /** Durée d'un trajet simple, en minutes entières (la même valeur sert à borner l'heure du retour). */
  durationMin: number;
  vehicleType: VehicleType;
  distanceSource: 'route' | 'estimate';
}

export interface PointDto {
  label: string;
  lat: number;
  lng: number;
}

export interface OfferDto {
  id: string;
  requestId: string;
  priceMad: number;
  message: string | null;
  status: OfferStatus;
  createdAt: string;
  driver: PublicUserDto;
  /**
   * Offre en attente dont le conducteur a accepté depuis une course qui chevauche celle-ci
   * (une excursion de l'un ou l'autre côté) : le client la voit, mais ne peut pas l'accepter.
   */
  driverUnavailable: boolean;
}

/** Une proposition envoyée par le conducteur, avec la course demandée (historique, toutes les offres). */
export interface DriverOfferDto {
  id: string;
  priceMad: number;
  message: string | null;
  status: OfferStatus;
  createdAt: string;
  updatedAt: string;
  request: {
    id: string;
    status: RequestStatus;
    tripType: TripType;
    originLabel: string;
    destLabel: string;
    departureAt: string;
    /** Prix demandé par le client. */
    priceMad: number;
    client: PublicUserDto;
  };
}

export interface RideRequestDto {
  id: string;
  status: RequestStatus;
  origin: PointDto;
  destination: PointDto;
  departureAt: string;
  tripType: TripType;
  /** Heure de retour choisie (aller-retour), null pour un aller simple. */
  returnAt: string | null;
  /** Arrivée du conducteur sur place (aller-retour), null tant qu'il n'est pas arrivé. */
  arrivedAt: string | null;
  /** Départ du retour (aller-retour), null tant que le retour n'a pas démarré. */
  returnStartedAt: string | null;
  /** Durée d'un trajet simple, en minutes entières. */
  durationMin: number | null;
  vehicleType: VehicleType;
  seats: number;
  distanceKm: number;
  minPriceMad: number;
  priceMad: number;
  finalPriceMad: number | null;
  note: string | null;
  createdAt: string;
  startedAt: string | null;
  /** Le client a confirmé le début de la course (le conducteur l'a démarrée : startedAt). */
  startConfirmedAt: string | null;
  completedAt: string | null;
  confirmedAt: string | null;
  client: PublicUserDto;
  driver: PublicUserDto | null;
  /** Nombre d'offres en attente (vue client). */
  pendingOffers: number;
  /** Offre du conducteur connecté sur cette demande, s'il y en a une. */
  myOffer: OfferDto | null;
  /** Numéro de l'autre partie, visible seulement une fois la course confirmée des deux côtés. */
  counterpartPhone: string | null;
  /** L'utilisateur connecté a-t-il déjà noté cette course ? */
  reviewedByMe: boolean;
  /** Fil conducteur : distance routière entre le conducteur et le point de départ du client. */
  pickupDistanceKm: number | null;
  pickupEtaMin: number | null;
  /** Position en direct du conducteur choisi, visible du client et du conducteur pendant la course. */
  driverLocation: DriverLocationDto | null;
}

export interface DriverLocationDto {
  lat: number;
  lng: number;
  at: string;
  /** Prochaine étape : le client, la destination, le client sur place (retour) ou le point de départ (retour). */
  target: 'pickup' | 'destination' | 'returnPickup' | 'home';
  distanceKm: number | null;
  etaMin: number | null;
}

export interface RouteDto {
  distanceKm: number;
  durationMin: number | null;
  /** Tracé [lat, lng] ; vide si le service d'itinéraire n'a pas répondu. */
  coordinates: [number, number][];
  source: 'route' | 'estimate';
}

export interface PlaceResultDto {
  label: string;
  detail: string | null;
  lat: number;
  lng: number;
  /** Le lieu est-il dans la région Souss-Massa ? SoussDrive ne fonctionne que dans cette région. */
  inRegion: boolean;
}

export type MessageKind = 'TEXT' | 'IMAGE' | 'VIDEO' | 'LOCATION';

export interface MessageDto {
  id: string;
  requestId: string;
  senderId: string;
  /** Prénom et nom de l'expéditeur, pour les notifications. */
  senderName: string;
  kind: MessageKind;
  /** Texte du message ; pour une position, l'adresse lisible. */
  body: string;
  /** Photo ou vidéo : lien signé, valable quelques heures, réservé aux participants de la course. */
  media: { url: string; mime: string } | null;
  location: { lat: number; lng: number } | null;
  createdAt: string;
}

export interface ReviewDto {
  id: string;
  stars: number;
  comment: string | null;
  createdAt: string;
  author: { id: string; fullName: string };
}

export interface CommissionDto {
  id: string;
  requestId: string;
  amountMad: number;
  rate: number;
  status: CommissionStatus;
  createdAt: string;
  driver: { id: string; fullName: string; phone: string };
  /** La course concernée, pour savoir d'où vient la commission. */
  ride: { origin: string; destination: string; priceMad: number; departureAt: string };
}

/** Les trois photos du dossier du permis. */
export type LicensePhoto = 'front' | 'back' | 'selfie';

export interface AdminUserDto extends MeDto {
  /** URL relatives des photos (routes réservées à l'admin), null si la photo manque ; null sans profil conducteur. */
  licensePhotos: Record<LicensePhoto, string | null> | null;
  faceCheck: FaceCheck | null;
  /** Similarité cosinus entre le selfie et le recto, remplie seulement si faceCheck = COMPUTED. */
  faceSimilarity: number | null;
  licenseSubmittedAt: string | null;
}

export interface AdminStatsDto {
  users: number;
  drivers: number;
  openRequests: number;
  completedRides: number;
  commissionPaidMad: number;
  pendingLicenses: number;
  /** Somme des soldes négatifs (ce que les conducteurs doivent), en valeur positive. */
  negativeBalancesMad: number;
  prepaidBalancesMad: number;
}

export interface DriverEarningsDto {
  rides: number;
  grossMad: number;
  commissionMad: number;
  netMad: number;
}

/** Événements temps réel envoyés par Socket.IO. */
export const SocketEvent = {
  REQUEST_NEW: 'request:new',
  REQUEST_UPDATED: 'request:updated',
  OFFER_NEW: 'offer:new',
  OFFER_UPDATED: 'offer:updated',
  MESSAGE_NEW: 'message:new',
  DRIVER_LOCATION: 'driver:location',
  WALLET_UPDATED: 'wallet:updated',
  RETURN_REMINDER: 'ride:return-reminder',
} as const;
export type SocketEvent = (typeof SocketEvent)[keyof typeof SocketEvent];

export interface ReturnReminderDto {
  requestId: string;
  text: string;
}

export interface WalletEntryDto {
  id: string;
  kind: WalletEntryKind;
  /** Montant signé : positif = crédit, négatif = débit. */
  amountMad: number;
  balanceAfterMad: number;
  note: string | null;
  ride: { requestId: string; origin: string; destination: string } | null;
  createdAt: string;
}

export interface WalletDto {
  balanceMad: number;
  low: boolean;
  entries: WalletEntryDto[];
}

export interface AdminWalletDto extends WalletDto {
  driver: { id: string; fullName: string; phone: string };
}

export interface DriverWalletRowDto {
  driver: { id: string; fullName: string; phone: string };
  balanceMad: number;
  lastEntryAt: string | null;
}
