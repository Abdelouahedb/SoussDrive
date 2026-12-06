import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { conflictsWithExcursion, isInSoussMassaBounds, OUT_OF_REGION_MESSAGE, returnWindow, SocketEvent, type RideRequestDto } from '@soussdrive/shared';
import type { z } from 'zod';
import type { createRequestSchema } from '@soussdrive/shared';
import type { AuthUser } from '../common/auth.decorators.js';
import { formatDuration, formatHour } from '../common/format-time.js';
import { requestInclude, toRequest } from '../common/mappers.js';
import type { Prisma } from '../generated/prisma/client.js';
import { GeoService } from '../pricing/geo.service.js';
import { PricingService } from '../pricing/pricing.service.js';
import { RoutingService } from '../pricing/routing.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';

type CreateRequest = z.output<typeof createRequestSchema>;

/** Une demande dont la date de départ est passée depuis plus de 30 min n'apparaît plus dans le fil. */
const FEED_GRACE_MS = 30 * 60_000;

@Injectable()
export class RequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
    private readonly realtime: RealtimeService,
    private readonly routing: RoutingService,
    private readonly geo: GeoService,
  ) {}

  /** US3 + US4 : publier une demande. Le prix minimum est recalculé ici, jamais pris de l'app. */
  async create(clientId: string, input: CreateRequest): Promise<RideRequestDto> {
    const existing = await this.prisma.rideRequest.findUnique({
      where: { clientRequestId: input.clientRequestId },
      include: requestInclude(clientId),
    });
    if (existing) {
      if (existing.clientId !== clientId) throw new ConflictException('Identifiant de demande déjà utilisé.');
      return toRequest(existing, clientId);
    }

    // SoussDrive ne fonctionne que dans la région Souss-Massa : d'abord le rectangle de la région
    // (rapide), puis la région réelle d'OpenStreetMap (le rectangle déborde sur Ouarzazate, Guelmim…).
    if (!isInSoussMassaBounds(input.origin) || !isInSoussMassaBounds(input.destination)) {
      throw new BadRequestException(OUT_OF_REGION_MESSAGE);
    }
    const [from, to] = await Promise.all([
      this.geo.reverse(input.origin.lat, input.origin.lng),
      this.geo.reverse(input.destination.lat, input.destination.lng),
    ]);
    if (!from.inRegion || !to.inRegion) throw new BadRequestException(OUT_OF_REGION_MESSAGE);

    const quote = await this.pricing.quote(input);
    if (input.priceMad < quote.minPriceMad) {
      throw new BadRequestException(
        `Le prix minimum pour ce trajet est de ${quote.minPriceMad} MAD (coût du carburant inclus).`,
      );
    }
    if (input.tripType === 'ROUND_TRIP' && input.returnAt) {
      const { earliest, latest } = returnWindow(input.departureAt, quote.durationMin);
      if (input.returnAt < earliest) {
        throw new BadRequestException(
          `Le retour doit être au plus tôt à ${formatHour(earliest)} : le trajet dure environ ${formatDuration(quote.durationMin)} et il faut au moins 30 min sur place.`,
        );
      }
      if (input.returnAt > latest) {
        throw new BadRequestException(
          `Le retour doit avoir lieu au plus tard 14 h après le départ, soit ${formatHour(latest)}.`,
        );
      }
    }

    const created = await this.prisma.rideRequest.create({
      data: {
        clientRequestId: input.clientRequestId,
        clientId,
        originLabel: input.origin.label,
        originLat: input.origin.lat,
        originLng: input.origin.lng,
        destLabel: input.destination.label,
        destLat: input.destination.lat,
        destLng: input.destination.lng,
        departureAt: input.departureAt,
        vehicleType: input.vehicleType,
        seats: input.seats,
        distanceKm: quote.distanceKm,
        minPriceMad: quote.minPriceMad,
        priceMad: input.priceMad,
        note: input.note || null,
        tripType: input.tripType,
        returnAt: input.tripType === 'ROUND_TRIP' ? input.returnAt : null,
        durationMin: quote.durationMin,
      },
      include: requestInclude(clientId),
    });
    this.realtime.toDrivers(SocketEvent.REQUEST_NEW, { requestId: created.id, vehicleType: created.vehicleType });
    return toRequest(created, clientId);
  }

  /** Demandes publiées par le client, les plus récentes d'abord. */
  async listForClient(clientId: string): Promise<RideRequestDto[]> {
    const rows = await this.prisma.rideRequest.findMany({
      where: { clientId },
      include: requestInclude(clientId),
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map((r) => toRequest(r, clientId));
  }

  /**
   * BF5 : demandes ouvertes que ce conducteur peut prendre (même type de véhicule, assez de places),
   * sans celles qu'il a refusées. Triées par date de départ.
   */
  async feed(
    driverId: string,
    opts: { near?: string; lat?: number; lng?: number; sort?: 'departure' | 'distance' } = {},
  ): Promise<RideRequestDto[]> {
    const { near } = opts;
    const profile = await this.prisma.driverProfile.findUnique({ where: { userId: driverId } });
    if (!profile) throw new ForbiddenException('Complétez d’abord votre profil conducteur.');

    const where: Prisma.RideRequestWhereInput = {
      status: 'OPEN',
      vehicleType: profile.vehicleType,
      seats: { lte: profile.seats },
      departureAt: { gte: new Date(Date.now() - FEED_GRACE_MS) },
      clientId: { not: driverId },
      dismissals: { none: { driverId } },
    };
    if (near) {
      where.OR = [
        { originLabel: { contains: near, mode: 'insensitive' } },
        { destLabel: { contains: near, mode: 'insensitive' } },
      ];
    }
    const rows = await this.prisma.rideRequest.findMany({
      where,
      include: requestInclude(driverId),
      orderBy: { departureAt: 'asc' },
      take: 50,
    });
    // Une excursion et une autre course qui se chevauchent ne vont pas ensemble : on retire ces demandes.
    const busy = await this.prisma.rideRequest.findMany({ where: { driverId, status: { in: ['MATCHED', 'IN_PROGRESS'] } } });
    const dtos = rows.filter((r) => !busy.some((b) => conflictsWithExcursion(r, b))).map((r) => toRequest(r, driverId));

    // Distance routière réelle entre le conducteur et le point de départ de chaque client.
    if (opts.lat !== undefined && opts.lng !== undefined && dtos.length) {
      const legs = await this.routing.fromOneToMany(
        { lat: opts.lat, lng: opts.lng },
        dtos.map((d) => d.origin),
      );
      dtos.forEach((d, i) => {
        d.pickupDistanceKm = legs[i]!.distanceKm;
        d.pickupEtaMin = legs[i]!.durationMin;
      });
      if (opts.sort === 'distance') dtos.sort((a, b) => (a.pickupDistanceKm ?? 0) - (b.pickupDistanceKm ?? 0));
    }
    return dtos;
  }

  /** Courses du conducteur : celles qu'il assure et celles où son offre attend une réponse. */
  async listForDriver(driverId: string): Promise<RideRequestDto[]> {
    const rows = await this.prisma.rideRequest.findMany({
      where: {
        OR: [{ driverId }, { offers: { some: { driverId, status: { in: ['PENDING', 'DECLINED'] } } }, status: 'OPEN' }],
      },
      include: requestInclude(driverId),
      orderBy: { departureAt: 'desc' },
      take: 100,
    });
    return rows.map((r) => toRequest(r, driverId));
  }

  async detail(id: string, viewer: AuthUser): Promise<RideRequestDto> {
    const row = await this.prisma.rideRequest.findUnique({ where: { id }, include: requestInclude(viewer.id) });
    if (!row) throw new NotFoundException('Cette demande n’existe pas.');
    const canView =
      viewer.role === 'ADMIN' ||
      row.clientId === viewer.id ||
      row.driverId === viewer.id ||
      (viewer.role === 'DRIVER' && (row.status === 'OPEN' || row.offers.length > 0));
    if (!canView) throw new ForbiddenException('Vous n’avez pas accès à cette demande.');
    return toRequest(row, viewer.id);
  }

  /** Le client annule sa demande, tant que la course n'a pas commencé. */
  async cancel(id: string, clientId: string): Promise<RideRequestDto> {
    const notify = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.rideRequest.updateMany({
        where: { id, clientId, status: { in: ['OPEN', 'MATCHED'] } },
        data: { status: 'CANCELLED', cancelledAt: new Date(), driverLat: null, driverLng: null, driverLocatedAt: null, driverDistanceKm: null, driverEtaMin: null },
      });
      if (!count) throw new ConflictException('Cette demande ne peut plus être annulée.');
      const offers = await tx.offer.findMany({
        where: { requestId: id, status: { in: ['PENDING', 'ACCEPTED'] } },
        select: { driverId: true },
      });
      await tx.offer.updateMany({
        where: { requestId: id, status: { in: ['PENDING', 'ACCEPTED'] } },
        data: { status: 'CLOSED' },
      });
      return offers.map((o) => o.driverId);
    });
    this.realtime.toUsers(notify, SocketEvent.REQUEST_UPDATED, { requestId: id });
    this.realtime.toDrivers(SocketEvent.REQUEST_UPDATED, { requestId: id });
    return this.detail(id, { id: clientId, role: 'CLIENT' });
  }

  /** Le conducteur refuse une demande : elle disparaît de son fil et son offre éventuelle est retirée. */
  async dismiss(id: string, driverId: string): Promise<void> {
    const request = await this.prisma.rideRequest.findUnique({ where: { id }, select: { clientId: true } });
    if (!request) throw new NotFoundException('Cette demande n’existe pas.');
    await this.prisma.$transaction([
      this.prisma.dismissal.upsert({
        where: { requestId_driverId: { requestId: id, driverId } },
        update: {},
        create: { requestId: id, driverId },
      }),
      this.prisma.offer.updateMany({
        where: { requestId: id, driverId, status: 'PENDING' },
        data: { status: 'WITHDRAWN' },
      }),
    ]);
    this.realtime.toUsers([request.clientId], SocketEvent.OFFER_UPDATED, { requestId: id });
  }
}
