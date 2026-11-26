import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { SocketEvent, splitFare, type LatLng } from '@soussdrive/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { RoutingService } from '../pricing/routing.service.js';
import { SettingsService } from '../pricing/settings.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';

/** On ne garde pas la position du conducteur une fois la course finie. */
const CLEAR_LOCATION = {
  driverLat: null,
  driverLng: null,
  driverLocatedAt: null,
  driverDistanceKm: null,
  driverEtaMin: null,
};

/**
 * Déroulement de la course une fois le conducteur choisi :
 * MATCHED → (conducteur) start → IN_PROGRESS → (conducteur) complete → COMPLETED → (client) confirm → CONFIRMED
 * Chaque étape est une mise à jour conditionnelle : un double clic ou une étape sautée est refusé.
 */
@Injectable()
export class LifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly realtime: RealtimeService,
    private readonly routing: RoutingService,
  ) {}

  /**
   * Position en direct du conducteur choisi. Avant le départ, on calcule sa distance jusqu'au client ;
   * pendant la course, jusqu'à la destination. Le client reçoit la mise à jour en temps réel.
   */
  async updateDriverLocation(id: string, driverId: string, pos: LatLng) {
    const ride = await this.prisma.rideRequest.findUnique({ where: { id } });
    if (!ride || ride.driverId !== driverId) throw new NotFoundException('Course introuvable.');
    if (ride.status !== 'MATCHED' && ride.status !== 'IN_PROGRESS') {
      throw new ConflictException('La position n’est partagée que pendant une course.');
    }
    // Au plus une mise à jour toutes les 5 secondes.
    if (ride.driverLocatedAt && Date.now() - ride.driverLocatedAt.getTime() < 5000) return;

    const target = ride.status === 'MATCHED' ? { lat: ride.originLat, lng: ride.originLng } : { lat: ride.destLat, lng: ride.destLng };
    const leg = await this.routing.leg(pos, target);
    await this.prisma.rideRequest.update({
      where: { id },
      data: {
        driverLat: pos.lat,
        driverLng: pos.lng,
        driverLocatedAt: new Date(),
        driverDistanceKm: leg.distanceKm,
        driverEtaMin: leg.durationMin,
      },
    });
    this.realtime.toUsers([ride.clientId, driverId], SocketEvent.DRIVER_LOCATION, {
      requestId: id,
      lat: pos.lat,
      lng: pos.lng,
      distanceKm: leg.distanceKm,
      etaMin: leg.durationMin,
    });
  }

  async start(id: string, driverId: string) {
    await this.transition(id, { driverId, status: 'MATCHED' }, { status: 'IN_PROGRESS', startedAt: new Date() },
      'La course ne peut pas démarrer : elle n’est pas confirmée ou a déjà commencé.');
  }

  async complete(id: string, driverId: string) {
    await this.transition(id, { driverId, status: 'IN_PROGRESS' }, { status: 'COMPLETED', completedAt: new Date(), ...CLEAR_LOCATION },
      'La course ne peut pas être terminée : elle n’a pas démarré.');
  }

  /** Le client confirme l'arrivée : la course est close et la commission SoussDrive est enregistrée. */
  async confirm(id: string, clientId: string) {
    const settings = await this.settings.get();
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.rideRequest.updateMany({
        where: { id, clientId, status: 'COMPLETED' },
        data: { status: 'CONFIRMED', confirmedAt: new Date() },
      });
      if (!count) throw new ConflictException('Le conducteur doit d’abord indiquer la fin de la course.');
      const ride = await tx.rideRequest.findUniqueOrThrow({ where: { id } });
      const { commissionMad } = splitFare(ride.finalPriceMad ?? ride.priceMad, settings.commissionRate);
      await tx.commission.create({
        data: { requestId: id, driverId: ride.driverId!, amountMad: commissionMad, rate: settings.commissionRate },
      });
    });
    await this.notify(id);
  }

  /**
   * Le conducteur se désiste avant le départ : la demande redevient ouverte pour les autres conducteurs.
   */
  async release(id: string, driverId: string) {
    await this.prisma.$transaction(async (tx) => {
      const ride = await tx.rideRequest.findUnique({ where: { id } });
      if (!ride) throw new NotFoundException('Cette demande n’existe pas.');
      const { count } = await tx.rideRequest.updateMany({
        where: { id, driverId, status: 'MATCHED' },
        data: { status: 'OPEN', driverId: null, acceptedOfferId: null, finalPriceMad: null, ...CLEAR_LOCATION },
      });
      if (!count) throw new ConflictException('Vous ne pouvez plus vous désister de cette course.');
      await tx.offer.updateMany({ where: { requestId: id, driverId }, data: { status: 'WITHDRAWN' } });
    });
    await this.notify(id);
    this.realtime.toDrivers(SocketEvent.REQUEST_NEW, { requestId: id });
  }

  private async transition(
    id: string,
    where: { driverId: string; status: 'MATCHED' | 'IN_PROGRESS' },
    data: { status: 'IN_PROGRESS' | 'COMPLETED'; startedAt?: Date; completedAt?: Date } & Partial<typeof CLEAR_LOCATION>,
    conflictMessage: string,
  ) {
    const exists = await this.prisma.rideRequest.count({ where: { id } });
    if (!exists) throw new NotFoundException('Cette demande n’existe pas.');
    const { count } = await this.prisma.rideRequest.updateMany({ where: { id, ...where }, data });
    if (!count) throw new ConflictException(conflictMessage);
    await this.notify(id);
  }

  private async notify(id: string) {
    const ride = await this.prisma.rideRequest.findUnique({
      where: { id },
      select: { clientId: true, driverId: true, status: true },
    });
    if (ride) this.realtime.toUsers([ride.clientId, ride.driverId], SocketEvent.REQUEST_UPDATED, { requestId: id, status: ride.status });
  }
}
