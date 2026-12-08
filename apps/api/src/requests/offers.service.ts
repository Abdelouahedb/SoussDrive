import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { fromCentimes, requiredBalanceCentimes, SocketEvent, type OfferDto } from '@soussdrive/shared';
import { offerInclude, toOffer } from '../common/mappers.js';
import { SettingsService } from '../pricing/settings.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { conflictMessage, driversWithExcursionConflict, findExcursionConflict } from './availability.js';

@Injectable()
export class OffersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    private readonly settings: SettingsService,
  ) {}

  /**
   * BF6 : le conducteur accepte la demande au prix du client ou propose un prix plus élevé.
   * S'il a déjà répondu, son offre est mise à jour (une offre par conducteur et par demande).
   */
  async submit(requestId: string, driverId: string, priceMad: number, message?: string): Promise<OfferDto> {
    const [driver, request] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: driverId }, include: { driverProfile: true } }),
      this.prisma.rideRequest.findUnique({ where: { id: requestId } }),
    ]);
    if (!request) throw new NotFoundException('Cette demande n’existe pas.');
    const profile = driver?.driverProfile;
    if (!driver?.isActive || !profile) throw new ForbiddenException('Votre compte conducteur n’est pas actif.');
    if (profile.licenseStatus !== 'APPROVED') {
      throw new ForbiddenException('Votre permis doit être vérifié avant de répondre aux demandes.');
    }
    if (request.status !== 'OPEN') throw new ConflictException('Cette demande n’est plus disponible.');
    if (request.vehicleType !== profile.vehicleType) {
      throw new BadRequestException('Cette demande concerne un autre type de véhicule.');
    }
    if (request.seats > profile.seats) {
      throw new BadRequestException('Votre véhicule n’a pas assez de places pour cette demande.');
    }
    if (priceMad < request.priceMad) {
      throw new BadRequestException(`Vous pouvez accepter ${request.priceMad} MAD ou proposer plus, pas moins.`);
    }

    const conflict = await findExcursionConflict(this.prisma, driverId, request);
    if (conflict) throw new ConflictException(conflictMessage(request, conflict));

    // La commission est prélevée sur le solde à la confirmation : le solde doit déjà la couvrir à ce prix.
    const required = requiredBalanceCentimes(priceMad, (await this.settings.get()).commissionRate);
    if (profile.balanceCentimes < required) {
      throw new ForbiddenException({
        statusCode: 403,
        error: 'Forbidden',
        code: 'INSUFFICIENT_BALANCE',
        message: `Solde insuffisant : il faut au moins ${fromCentimes(required).toFixed(2).replace('.', ',')} MAD pour cette course. Rechargez votre solde.`,
      });
    }

    const existing = await this.prisma.offer.findUnique({
      where: { requestId_driverId: { requestId, driverId } },
    });
    if (existing?.status === 'ACCEPTED') throw new ConflictException('Votre offre a déjà été acceptée.');

    const offer = await this.prisma.offer.upsert({
      where: { requestId_driverId: { requestId, driverId } },
      update: { priceMad, message: message || null, status: 'PENDING' },
      create: { requestId, driverId, priceMad, message: message || null },
      include: offerInclude,
    });
    await this.prisma.dismissal.deleteMany({ where: { requestId, driverId } });
    this.realtime.toUsers([request.clientId], SocketEvent.OFFER_NEW, { requestId, offerId: offer.id });
    return toOffer(offer);
  }

  async withdraw(offerId: string, driverId: string): Promise<void> {
    const offer = await this.prisma.offer.findUnique({ where: { id: offerId }, include: { request: true } });
    if (!offer || offer.driverId !== driverId) throw new NotFoundException('Offre introuvable.');
    const { count } = await this.prisma.offer.updateMany({
      where: { id: offerId, status: 'PENDING' },
      data: { status: 'WITHDRAWN' },
    });
    if (!count) throw new ConflictException('Cette offre ne peut plus être retirée.');
    this.realtime.toUsers([offer.request.clientId], SocketEvent.OFFER_UPDATED, { requestId: offer.requestId });
  }

  /**
   * Offres reçues sur une demande, visibles par le client qui l'a publiée. Les moins chères d'abord.
   * Une offre dont le conducteur a pris depuis une course qui chevauche celle-ci reste listée, marquée
   * indisponible : elle redevient acceptable si cette course est annulée.
   */
  async listForRequest(requestId: string, clientId: string): Promise<OfferDto[]> {
    const request = await this.prisma.rideRequest.findUnique({ where: { id: requestId } });
    if (!request) throw new NotFoundException('Cette demande n’existe pas.');
    if (request.clientId !== clientId) throw new ForbiddenException('Vous n’avez pas accès à ces offres.');
    const offers = await this.prisma.offer.findMany({
      where: { requestId, status: { in: ['PENDING', 'ACCEPTED'] } },
      include: offerInclude,
      orderBy: [{ priceMad: 'asc' }, { createdAt: 'asc' }],
    });
    const pending = offers.filter((o) => o.status === 'PENDING').map((o) => o.driverId);
    const busy = request.status === 'OPEN' ? await driversWithExcursionConflict(this.prisma, pending, request) : new Set<string>();
    return offers.map((o) => toOffer(o, o.status === 'PENDING' && busy.has(o.driverId)));
  }

  /**
   * Le client accepte une offre. Mises à jour conditionnelles dans une transaction :
   * si deux acceptations arrivent en même temps, PostgreSQL verrouille la ligne et une seule réussit
   * (risque technique R3).
   */
  async accept(offerId: string, clientId: string): Promise<void> {
    const offer = await this.prisma.offer.findUnique({ where: { id: offerId } });
    if (!offer) throw new NotFoundException('Offre introuvable.');

    const others = await this.prisma.$transaction(async (tx) => {
      const req = await tx.rideRequest.updateMany({
        where: { id: offer.requestId, clientId, status: 'OPEN' },
        data: {
          status: 'MATCHED',
          driverId: offer.driverId,
          acceptedOfferId: offer.id,
          finalPriceMad: offer.priceMad,
        },
      });
      if (!req.count) throw new ConflictException('Cette demande a déjà un conducteur ou a été annulée.');

      const accepted = await tx.offer.updateMany({
        where: { id: offerId, status: 'PENDING' },
        data: { status: 'ACCEPTED' },
      });
      if (!accepted.count) throw new ConflictException('Le conducteur a retiré cette offre.');

      // Deux acceptations du même conducteur s'attendent ici : la seconde voit la course déjà confirmée
      // par la première (READ COMMITTED : nouvelle photographie des données à chaque requête).
      await tx.$queryRaw`SELECT 1 FROM "DriverProfile" WHERE "userId" = ${offer.driverId} FOR UPDATE`;
      const ride = await tx.rideRequest.findUniqueOrThrow({ where: { id: offer.requestId } });
      if (await findExcursionConflict(tx, offer.driverId, ride)) {
        throw new ConflictException('Ce conducteur n’est plus disponible à cette heure-là. Choisissez une autre offre.');
      }

      const losing = await tx.offer.findMany({
        where: { requestId: offer.requestId, status: 'PENDING' },
        select: { driverId: true },
      });
      await tx.offer.updateMany({
        where: { requestId: offer.requestId, status: 'PENDING' },
        data: { status: 'CLOSED' },
      });
      return losing.map((o) => o.driverId);
    });

    const payload = { requestId: offer.requestId };
    this.realtime.toUsers([offer.driverId], SocketEvent.OFFER_UPDATED, { ...payload, accepted: true });
    this.realtime.toUsers(others, SocketEvent.OFFER_UPDATED, payload);
    this.realtime.toDrivers(SocketEvent.REQUEST_UPDATED, payload);
  }

  async decline(offerId: string, clientId: string): Promise<void> {
    const offer = await this.prisma.offer.findUnique({ where: { id: offerId }, include: { request: true } });
    if (!offer || offer.request.clientId !== clientId) throw new NotFoundException('Offre introuvable.');
    const { count } = await this.prisma.offer.updateMany({
      where: { id: offerId, status: 'PENDING' },
      data: { status: 'DECLINED' },
    });
    if (!count) throw new ConflictException('Cette offre n’est plus en attente.');
    this.realtime.toUsers([offer.driverId], SocketEvent.OFFER_UPDATED, { requestId: offer.requestId });
  }
}
