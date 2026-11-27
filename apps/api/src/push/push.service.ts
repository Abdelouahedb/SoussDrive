import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
/** Expo accepte au plus 100 notifications par requête. */
const BATCH = 100;

export interface PushMessage {
  title: string;
  body: string;
  data: Record<string, string>;
  /** Canal Android créé par l'app (voir providers/notifications.tsx). */
  channelId?: string;
}

type Ticket = { status: 'ok' | 'error'; details?: { error?: string } };

/**
 * Notifications push via le service d'Expo (pas de clé nécessaire côté serveur).
 * L'app n'enregistre un jeton que si le projet est lié à Expo (`eas init`) : sans jeton, rien n'est envoyé.
 * Les envois ne bloquent jamais l'action qui les déclenche : les erreurs sont seulement journalisées.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(private readonly prisma: PrismaService) {}

  async register(userId: string, token: string, platform?: string): Promise<void> {
    // Un appareil change parfois de compte : le jeton suit le dernier utilisateur connecté.
    await this.prisma.pushToken.upsert({
      where: { token },
      update: { userId, platform: platform ?? null },
      create: { token, userId, platform: platform ?? null },
    });
  }

  async unregister(userId: string, token: string): Promise<void> {
    await this.prisma.pushToken.deleteMany({ where: { token, userId } });
  }

  /** Envoie la notification à tous les appareils de l'utilisateur, sans attendre ni lever d'erreur. */
  notifyUser(userId: string | null | undefined, message: PushMessage): void {
    if (!userId) return;
    void this.send(userId, message).catch((err) =>
      this.logger.warn(`Notification non envoyée : ${(err as Error).message}`),
    );
  }

  private async send(userId: string, message: PushMessage): Promise<void> {
    const tokens = (await this.prisma.pushToken.findMany({ where: { userId }, select: { token: true } })).map(
      (t) => t.token,
    );
    for (let i = 0; i < tokens.length; i += BATCH) {
      const batch = tokens.slice(i, i + BATCH);
      const res = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(
          batch.map((to) => ({ to, sound: 'default', priority: 'high', ...message })),
        ),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`Expo a répondu ${res.status}`);
      const { data } = (await res.json()) as { data?: Ticket[] };
      // Appareil désinscrit (application supprimée, notifications refusées) : on oublie son jeton.
      const dead = batch.filter((_, j) => data?.[j]?.details?.error === 'DeviceNotRegistered');
      if (dead.length) await this.prisma.pushToken.deleteMany({ where: { token: { in: dead } } });
    }
  }
}
