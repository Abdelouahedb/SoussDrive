import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { canStartRide, driverTarget, fromCentimes, locationVisibleToClient, SocketEvent, splitFare, startAllowedFrom, toCentimes, type LatLng } from '@soussdrive/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { formatHour } from '../common/format-time.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RoutingService } from '../pricing/routing.service.js';
import { SettingsService } from '../pricing/settings.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { WalletService } from '../wallet/wallet.service.js';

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
 * Pendant IN_PROGRESS, le client confirme aussi le début (confirm-start) : début et fin sont validés des deux côtés.
 * Chaque étape est une mise à jour conditionnelle : un double clic ou une étape sautée est refusé.
 */
@Injectable()
export class LifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly realtime: RealtimeService,
    private readonly routing: RoutingService,
    private readonly wallet: WalletService,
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

    // Départ et maison : le point de départ du client ; destination et retour : le lieu de l'excursion.
    const goal = driverTarget(ride);
    const target = goal === 'pickup' || goal === 'home' ? { lat: ride.originLat, lng: ride.originLng } : { lat: ride.destLat, lng: ride.destLng };
    // Pendant l'attente sur place, le client ne voit pas où est le conducteur (voir locationVisibleToClient) :
    // pas d'appel à OSRM toutes les 5 secondes, l'estimation en ligne droite suffit à l'écran du conducteur.
    const now = new Date();
    const visible = locationVisibleToClient(ride, now);
    const leg = visible ? await this.routing.leg(pos, target) : this.routing.estimate(pos, target);
    await this.prisma.rideRequest.update({
      where: { id },
      data: {
        driverLat: pos.lat,
        driverLng: pos.lng,
        driverLocatedAt: now,
        driverDistanceKm: leg.distanceKm,
        driverEtaMin: leg.durationMin,
      },
    });
    const recipients = visible ? [ride.clientId, driverId] : [driverId];
    this.realtime.toUsers(recipients, SocketEvent.DRIVER_LOCATION, {
      requestId: id,
      lat: pos.lat,
      lng: pos.lng,
      distanceKm: leg.distanceKm,
      etaMin: leg.durationMin,
    });
  }

  async start(id: string, driverId: string) {
    // Pas de démarrage la veille : au plus tôt 1 h avant l'heure prévue (voir START_EARLY_MIN).
    const ride = await this.prisma.rideRequest.findUnique({ where: { id }, select: { departureAt: true } });
    if (ride && !canStartRide(ride.departureAt)) {
      const from = formatHour(startAllowedFrom(ride.departureAt));
      throw new ConflictException(`Trop tôt : vous pourrez démarrer la course à partir de ${from}.`);
    }
    // Une seule excursion à la fois : on ne démarre rien tant que la précédente n'est pas terminée.
    const running = await this.prisma.rideRequest.count({
      where: { driverId, status: 'IN_PROGRESS', tripType: 'ROUND_TRIP', id: { not: id } },
    });
    if (running) throw new ConflictException('Terminez d’abord votre excursion en cours.');
    await this.transition(id, { driverId, status: 'MATCHED' }, { status: 'IN_PROGRESS', startedAt: new Date() },
      'La course ne peut pas démarrer : elle n’est pas confirmée ou a déjà commencé.');
  }

  /**
   * Le client confirme à son tour le début de la course, une fois à bord : le départ est alors validé
   * par les deux participants (startedAt côté conducteur, startConfirmedAt côté client).
   */
  async confirmStart(id: string, clientId: string) {
    await this.transition(id, { clientId, status: 'IN_PROGRESS', startConfirmedAt: null }, { startConfirmedAt: new Date() },
      'Le début ne peut pas être confirmé : le conducteur n’a pas démarré la course, ou c’est déjà fait.');
  }

  /** Excursion : le conducteur signale son arrivée sur place, le temps d'attente commence. */
  async arrive(id: string, driverId: string) {
    await this.transition(id, { driverId, status: 'IN_PROGRESS', tripType: 'ROUND_TRIP', arrivedAt: null }, { arrivedAt: new Date() },
      'L’arrivée sur place ne peut pas être signalée : ce n’est pas une excursion en cours, ou elle est déjà signalée.');
  }

  /** Excursion : le conducteur repart avec le client vers le point de départ. */
  async startReturn(id: string, driverId: string) {
    await this.transition(id, { driverId, status: 'IN_PROGRESS', tripType: 'ROUND_TRIP', arrivedAt: { not: null }, returnStartedAt: null },
      { returnStartedAt: new Date() }, 'Le retour ne peut pas commencer : signalez d’abord votre arrivée sur place.');
  }

  async complete(id: string, driverId: string) {
    await this.transition(id, { driverId, status: 'IN_PROGRESS' }, { status: 'COMPLETED', completedAt: new Date(), ...CLEAR_LOCATION },
      'La course ne peut pas être terminée : elle n’a pas démarré.');
  }

  /** Le client confirme l'arrivée : la course est close et la commission SoussDrive est enregistrée. */
  async confirm(id: string, clientId: string) {
    const done = await this.close(id, { clientId });
    if (!done) throw new ConflictException('Le conducteur doit d’abord indiquer la fin de la course.');
  }

  /**
   * Clôt une course terminée (statut COMPLETED), enregistre la commission SoussDrive et la prélève
   * sur le solde du conducteur, dans la même transaction. Un solde insuffisant ne bloque jamais la clôture.
   * Sert à la confirmation du client et à la confirmation automatique (voir ExpiryService).
   * Renvoie false si la course n'était pas, ou plus, à confirmer.
   */
  async close(id: string, where: { clientId?: string } = {}): Promise<boolean> {
    const settings = await this.settings.get();
    const debit = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.rideRequest.updateMany({
        where: { id, ...where, status: 'COMPLETED' },
        data: { status: 'CONFIRMED', confirmedAt: new Date() },
      });
      if (!count) return null;
      const ride = await tx.rideRequest.findUniqueOrThrow({ where: { id } });
      const { commissionMad } = splitFare(ride.finalPriceMad ?? ride.priceMad, settings.commissionRate);
      const driverId = ride.driverId!;
      const commission = await tx.commission.create({
        data: {
          requestId: id,
          driverId,
          amountMad: commissionMad,
          rate: settings.commissionRate,
          status: 'PAID',
          paidAt: new Date(),
        },
      });
      const balanceCentimes = await this.wallet.apply(tx, driverId, {
        kind: 'COMMISSION',
        amountCentimes: -toCentimes(commissionMad),
        commissionId: commission.id,
      });
      return { driverId, balanceCentimes };
    });
    if (!debit) return false;
    this.realtime.toUsers([debit.driverId], SocketEvent.WALLET_UPDATED, { balanceMad: fromCentimes(debit.balanceCentimes) });
    await this.notify(id);
    return true;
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
    where: Prisma.RideRequestWhereInput,
    data: Prisma.RideRequestUpdateManyMutationInput,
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
