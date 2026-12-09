import type {
  DriverOfferDto,
  MeDto,
  OfferDto,
  PublicUserDto,
  RideRequestDto,
} from '@soussdrive/shared';
import { CONTACT_STATUSES, driverTarget, locationVisibleToClient } from '@soussdrive/shared';
import type { Prisma } from '../generated/prisma/client.js';

/** Champs utilisateur à charger pour construire un PublicUserDto. */
export const publicUserSelect = {
  id: true,
  fullName: true,
  role: true,
  ratingAvg: true,
  ratingCount: true,
  phone: true,
  emailVerifiedAt: true,
  driverProfile: true,
} satisfies Prisma.UserSelect;

type PublicUserRow = Prisma.UserGetPayload<{ select: typeof publicUserSelect }>;

export function toPublicUser(u: PublicUserRow): PublicUserDto {
  const p = u.driverProfile;
  return {
    id: u.id,
    fullName: u.fullName,
    role: u.role,
    ratingAvg: Math.round(u.ratingAvg * 10) / 10,
    ratingCount: u.ratingCount,
    emailVerified: u.emailVerifiedAt !== null,
    vehicle: p ? { type: p.vehicleType, model: p.vehicleModel, plate: p.plate, seats: p.seats } : null,
    licenseStatus: p ? p.licenseStatus : null,
  };
}

type MeRow = Prisma.UserGetPayload<{ include: { driverProfile: true } }>;

export function toMe(u: MeRow): MeDto {
  return {
    ...toPublicUser(u),
    phone: u.phone,
    email: u.email,
    isActive: u.isActive,
    createdAt: u.createdAt.toISOString(),
    licenseRejectReason: u.driverProfile?.licenseRejectReason ?? null,
  };
}

export const offerInclude = {
  driver: { select: publicUserSelect },
} satisfies Prisma.OfferInclude;

type OfferRow = Prisma.OfferGetPayload<{ include: typeof offerInclude }>;

export function toOffer(o: OfferRow, driverUnavailable = false): OfferDto {
  return {
    id: o.id,
    requestId: o.requestId,
    priceMad: o.priceMad,
    message: o.message,
    status: o.status,
    createdAt: o.createdAt.toISOString(),
    driver: toPublicUser(o.driver),
    driverUnavailable,
  };
}

export const driverOfferInclude = {
  request: {
    select: {
      id: true,
      status: true,
      tripType: true,
      originLabel: true,
      destLabel: true,
      departureAt: true,
      priceMad: true,
      client: { select: publicUserSelect },
    },
  },
} satisfies Prisma.OfferInclude;

export function toDriverOffer(o: Prisma.OfferGetPayload<{ include: typeof driverOfferInclude }>): DriverOfferDto {
  const r = o.request;
  return {
    id: o.id,
    priceMad: o.priceMad,
    message: o.message,
    status: o.status,
    createdAt: o.createdAt.toISOString(),
    updatedAt: o.updatedAt.toISOString(),
    request: {
      id: r.id,
      status: r.status,
      tripType: r.tripType,
      originLabel: r.originLabel,
      destLabel: r.destLabel,
      departureAt: r.departureAt.toISOString(),
      priceMad: r.priceMad,
      client: toPublicUser(r.client),
    },
  };
}

/** Relations à charger pour construire un RideRequestDto du point de vue de `viewerId`. */
export function requestInclude(viewerId: string) {
  return {
    client: { select: publicUserSelect },
    driver: { select: publicUserSelect },
    offers: { where: { driverId: viewerId }, include: offerInclude },
    reviews: { where: { authorId: viewerId }, select: { id: true } },
    _count: { select: { offers: { where: { status: 'PENDING' } } } },
  } satisfies Prisma.RideRequestInclude;
}

type RequestRow = Prisma.RideRequestGetPayload<{ include: ReturnType<typeof requestInclude> }>;

export function toRequest(r: RequestRow, viewerId: string, now: Date = new Date()): RideRequestDto {
  const isClient = r.clientId === viewerId;
  const isDriver = r.driverId === viewerId;
  const canContact = (CONTACT_STATUSES as readonly string[]).includes(r.status);
  let counterpartPhone: string | null = null;
  if (canContact && isClient && r.driver) counterpartPhone = r.driver.phone;
  if (canContact && isDriver) counterpartPhone = r.client.phone;

  const myOffer = r.offers[0];
  // Position en direct : seulement pour le client et le conducteur choisi, et seulement pendant la course.
  const tracking = r.status === 'MATCHED' || r.status === 'IN_PROGRESS';
  // Pendant l'attente d'une excursion, le client ne voit pas le conducteur avant l'heure de retour proche.
  const hiddenFromClient = isClient && !isDriver && !locationVisibleToClient(r, now);
  const driverLocation =
    tracking && !hiddenFromClient && (isClient || isDriver) && r.driverLat !== null && r.driverLng !== null && r.driverLocatedAt
      ? {
          lat: r.driverLat,
          lng: r.driverLng,
          at: r.driverLocatedAt.toISOString(),
          target: driverTarget(r),
          distanceKm: r.driverDistanceKm,
          etaMin: r.driverEtaMin,
        }
      : null;
  return {
    id: r.id,
    status: r.status,
    origin: { label: r.originLabel, lat: r.originLat, lng: r.originLng },
    destination: { label: r.destLabel, lat: r.destLat, lng: r.destLng },
    departureAt: r.departureAt.toISOString(),
    vehicleType: r.vehicleType,
    seats: r.seats,
    distanceKm: r.distanceKm,
    minPriceMad: r.minPriceMad,
    priceMad: r.priceMad,
    finalPriceMad: r.finalPriceMad,
    note: r.note,
    tripType: r.tripType,
    returnAt: r.returnAt?.toISOString() ?? null,
    arrivedAt: r.arrivedAt?.toISOString() ?? null,
    returnStartedAt: r.returnStartedAt?.toISOString() ?? null,
    durationMin: r.durationMin,
    createdAt: r.createdAt.toISOString(),
    startedAt: r.startedAt?.toISOString() ?? null,
    startConfirmedAt: r.startConfirmedAt?.toISOString() ?? null,
    completedAt: r.completedAt?.toISOString() ?? null,
    confirmedAt: r.confirmedAt?.toISOString() ?? null,
    client: toPublicUser(r.client),
    driver: r.driver ? toPublicUser(r.driver) : null,
    pendingOffers: isClient ? r._count.offers : 0,
    myOffer: myOffer ? toOffer(myOffer) : null,
    counterpartPhone,
    reviewedByMe: r.reviews.length > 0,
    pickupDistanceKm: null,
    pickupEtaMin: null,
    driverLocation,
  };
}
