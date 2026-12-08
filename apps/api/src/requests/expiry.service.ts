import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { CLIENT_REMINDER_BEFORE_MIN, DRIVER_REMINDER_BEFORE_MIN, expiryCutoffs, SocketEvent } from '@soussdrive/shared';
import { formatHour } from '../common/format-time.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PushService } from '../push/push.service.js';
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
    private readonly push: PushService,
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

  async run(now: Date = new Date()): Promise<{ expired: number; confirmed: number; reminders: number }> {
    if (this.running) return { expired: 0, confirmed: 0, reminders: 0 };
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

      const reminders = await this.sendReturnReminders(now);

      if (stale.length || confirmed || reminders) {
        this.logger.log(`${stale.length} course(s) expirée(s), ${confirmed} confirmée(s) automatiquement, ${reminders} rappel(s) de retour.`);
      }
      return { expired: stale.length, confirmed, reminders };
    } catch (err) {
      this.logger.error('Nettoyage des courses impossible', err as Error);
      return { expired: 0, confirmed: 0, reminders: 0 };
    } finally {
      this.running = false;
    }
  }

  /**
   * Rappels du retour d'excursion : chacun n'est envoyé qu'une fois (réservé par un updateMany conditionnel).
   * Une heure de retour déjà passée (l'API était arrêtée au moment du rappel) n'est plus rappelée.
   */
  private async sendReturnReminders(now: Date): Promise<number> {
    const driverLimit = new Date(now.getTime() + DRIVER_REMINDER_BEFORE_MIN * 60_000);
    const clientLimit = new Date(now.getTime() + CLIENT_REMINDER_BEFORE_MIN * 60_000);
    const due = await this.prisma.rideRequest.findMany({
      where: {
        tripType: 'ROUND_TRIP',
        status: 'IN_PROGRESS',
        returnStartedAt: null,
        returnAt: { gt: now, lte: driverLimit },
        OR: [{ driverReminderSentAt: null }, { clientReminderSentAt: null }],
      },
      select: {
        id: true,
        clientId: true,
        driverId: true,
        destLabel: true,
        returnAt: true,
        driverReminderSentAt: true,
        clientReminderSentAt: true,
        client: { select: { fullName: true } },
      },
    });

    let sent = 0;
    for (const r of due) {
      if (!r.returnAt) continue;
      const hour = formatHour(r.returnAt);
      if (r.driverId && !r.driverReminderSentAt) {
        const claim = await this.prisma.rideRequest.updateMany({
          where: { id: r.id, driverReminderSentAt: null },
          data: { driverReminderSentAt: now },
        });
        if (claim.count === 1) {
          const firstName = r.client.fullName.trim().split(/\s+/)[0] ?? '';
          this.sendReminder(r.driverId, r.id, `Retour de ${firstName} à ${r.destLabel} à ${hour}`);
          sent++;
        }
      }
      if (!r.clientReminderSentAt && r.returnAt <= clientLimit) {
        const claim = await this.prisma.rideRequest.updateMany({
          where: { id: r.id, clientReminderSentAt: null },
          data: { clientReminderSentAt: now },
        });
        if (claim.count === 1) {
          this.sendReminder(r.clientId, r.id, `Votre conducteur revient vous chercher à ${hour}.`);
          sent++;
        }
      }
    }
    return sent;
  }

  private sendReminder(userId: string, requestId: string, text: string) {
    this.realtime.toUsers([userId], SocketEvent.RETURN_REMINDER, { requestId, text });
    this.push.notifyUser(userId, {
      title: 'Retour de l’excursion',
      body: text,
      data: { type: 'request', requestId },
    });
  }
}
