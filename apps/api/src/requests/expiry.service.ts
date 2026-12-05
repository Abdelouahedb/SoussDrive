import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { expiryCutoffs, SocketEvent } from '@soussdrive/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { LifecycleService } from './lifecycle.service.js';

/** Fréquence du nettoyage. */
const EVERY_MS = 5 * 60_000;

/**
 * Nettoyage automatique des courses périmées (règles dans packages/shared/src/rules.ts) :
 * - demande sans conducteur, départ passé depuis 1 h → EXPIRED ;
 * - course acceptée jamais démarrée, départ passé depuis 6 h → EXPIRED ;
 * - arrivée signalée sans confirmation du client depuis 24 h → CONFIRMED (avec commission).
 * Lancé au démarrage de l'API puis toutes les 5 minutes.
 */
@Injectable()
export class ExpiryService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ExpiryService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    private readonly lifecycle: LifecycleService,
  ) {}

  onModuleInit() {
    // Pas de minuterie pendant les tests : ils appellent run() eux-mêmes.
    if (process.env.NODE_ENV === 'test') return;
    void this.run();
    this.timer = setInterval(() => void this.run(), EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async run(now: Date = new Date()): Promise<{ expired: number; confirmed: number }> {
    if (this.running) return { expired: 0, confirmed: 0 };
    this.running = true;
    try {
      const cutoff = expiryCutoffs(now);
      const stale = await this.prisma.rideRequest.findMany({
        where: {
          OR: [
            { status: 'OPEN', departureAt: { lt: cutoff.openDepartedBefore } },
            { status: 'MATCHED', departureAt: { lt: cutoff.matchedDepartedBefore } },
          ],
        },
        select: { id: true, clientId: true, driverId: true, offers: { select: { driverId: true } } },
      });

      for (const r of stale) {
        await this.prisma.$transaction([
          this.prisma.rideRequest.updateMany({
            where: { id: r.id, status: { in: ['OPEN', 'MATCHED'] } },
            data: {
              status: 'EXPIRED',
              driverLat: null,
              driverLng: null,
              driverLocatedAt: null,
              driverDistanceKm: null,
              driverEtaMin: null,
            },
          }),
          this.prisma.offer.updateMany({
            where: { requestId: r.id, status: { in: ['PENDING', 'ACCEPTED'] } },
            data: { status: 'CLOSED' },
          }),
        ]);
        const people = [r.clientId, r.driverId, ...r.offers.map((o) => o.driverId)];
        this.realtime.toUsers(people, SocketEvent.REQUEST_UPDATED, { requestId: r.id, status: 'EXPIRED' });
      }

      const toConfirm = await this.prisma.rideRequest.findMany({
        where: { status: 'COMPLETED', completedAt: { lt: cutoff.completedBefore } },
        select: { id: true },
      });
      let confirmed = 0;
      for (const r of toConfirm) if (await this.lifecycle.close(r.id)) confirmed++;

      if (stale.length || confirmed) {
        this.logger.log(`${stale.length} course(s) expirée(s), ${confirmed} confirmée(s) automatiquement.`);
      }
      return { expired: stale.length, confirmed };
    } catch (err) {
      this.logger.error('Nettoyage des courses impossible', err as Error);
      return { expired: 0, confirmed: 0 };
    } finally {
      this.running = false;
    }
  }
}
