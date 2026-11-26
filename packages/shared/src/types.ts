import type {
  CommissionStatus,
  LicenseStatus,
  OfferStatus,
  RequestStatus,
  Role,
  VehicleType,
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
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: MeDto;
}

export interface QuoteDto extends MinPriceBreakdown {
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
}

export interface RideRequestDto {
  id: string;
  status: RequestStatus;
  origin: PointDto;
  destination: PointDto;
  departureAt: string;
  vehicleType: VehicleType;
  seats: number;
  distanceKm: number;
  minPriceMad: number;
  priceMad: number;
  finalPriceMad: number | null;
  note: string | null;
  createdAt: string;
  startedAt: string | null;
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
}

export interface MessageDto {
  id: string;
  requestId: string;
  senderId: string;
  body: string;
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
}

export interface AdminUserDto extends MeDto {
  licensePhotoUrl: string | null;
}

export interface AdminStatsDto {
  users: number;
  drivers: number;
  openRequests: number;
  completedRides: number;
  commissionDueMad: number;
  commissionPaidMad: number;
  pendingLicenses: number;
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
} as const;
export type SocketEvent = (typeof SocketEvent)[keyof typeof SocketEvent];
