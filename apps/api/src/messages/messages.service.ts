import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CHAT_IMAGE_MAX_MB, CONTACT_STATUSES, messagePreview, SocketEvent, type MessageDto } from '@soussdrive/shared';
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import type { Message } from '../generated/prisma/client.js';
import { GeoService } from '../pricing/geo.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PushService } from '../push/push.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { CHAT_IMAGE_TYPES, CHAT_UPLOAD_DIR } from './chat-uploads.js';
import { MediaLinks } from './media-links.js';

type NewMessage = Pick<Message, 'kind' | 'body' | 'mediaPath' | 'mediaMime' | 'lat' | 'lng'>;
type MessageRow = Message & { sender: { fullName: string } };
const withSender = { sender: { select: { fullName: true } } } as const;

/**
 * Messagerie entre le client et le conducteur choisi, pour organiser la course :
 * texte, photo, vidéo ou position partagée.
 */
@Injectable()
export class MessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    private readonly links: MediaLinks,
    private readonly geo: GeoService,
    private readonly push: PushService,
  ) {}

  private async participants(requestId: string, userId: string) {
    const ride = await this.prisma.rideRequest.findUnique({
      where: { id: requestId },
      select: { clientId: true, driverId: true, status: true },
    });
    if (!ride) throw new NotFoundException('Cette demande n’existe pas.');
    if (ride.clientId !== userId && ride.driverId !== userId) {
      throw new ForbiddenException('Seuls le client et le conducteur de la course peuvent échanger des messages.');
    }
    return ride;
  }

  private async openRide(requestId: string, senderId: string) {
    const ride = await this.participants(requestId, senderId);
    if (!(CONTACT_STATUSES as readonly string[]).includes(ride.status)) {
      throw new ConflictException('La messagerie est fermée pour cette course.');
    }
    return ride;
  }

  /** Construit la réponse : les photos et vidéos reçoivent un lien signé temporaire. */
  private async toDto(m: MessageRow): Promise<MessageDto> {
    return {
      id: m.id,
      requestId: m.requestId,
      senderId: m.senderId,
      senderName: m.sender.fullName,
      kind: m.kind,
      body: m.body,
      media:
        m.mediaPath && m.mediaMime ? { url: `/media/${await this.links.sign(m.id)}`, mime: m.mediaMime } : null,
      location: m.lat !== null && m.lng !== null ? { lat: m.lat, lng: m.lng } : null,
      createdAt: m.createdAt.toISOString(),
    };
  }

  async list(requestId: string, userId: string): Promise<MessageDto[]> {
    await this.participants(requestId, userId);
    const rows = await this.prisma.message.findMany({
      where: { requestId },
      include: withSender,
      orderBy: { createdAt: 'asc' },
      take: 500,
    });
    return Promise.all(rows.map((r) => this.toDto(r)));
  }

  private async create(requestId: string, senderId: string, ride: { clientId: string; driverId: string | null }, data: NewMessage) {
    const msg = await this.toDto(
      await this.prisma.message.create({ data: { requestId, senderId, ...data }, include: withSender }),
    );
    const recipient = senderId === ride.clientId ? ride.driverId : ride.clientId;
    // Application ouverte : le bandeau arrive par le temps réel. Fermée ou en arrière-plan : notification push.
    this.realtime.toUsers([recipient, senderId], SocketEvent.MESSAGE_NEW, msg);
    this.push.notifyUser(recipient, {
      title: msg.senderName,
      body: messagePreview(msg.kind, msg.body),
      channelId: 'messages',
      data: { type: 'message', requestId },
    });
    return msg;
  }

  async sendText(requestId: string, senderId: string, body: string): Promise<MessageDto> {
    const ride = await this.openRide(requestId, senderId);
    return this.create(requestId, senderId, ride, {
      kind: 'TEXT',
      body,
      mediaPath: null,
      mediaMime: null,
      lat: null,
      lng: null,
    });
  }

  /** Position partagée : l'adresse est retrouvée ici pour s'afficher directement dans la bulle. */
  async sendLocation(requestId: string, senderId: string, lat: number, lng: number): Promise<MessageDto> {
    const ride = await this.openRide(requestId, senderId);
    const place = await this.geo.reverse(lat, lng);
    return this.create(requestId, senderId, ride, {
      kind: 'LOCATION',
      body: place.label,
      mediaPath: null,
      mediaMime: null,
      lat,
      lng,
    });
  }

  async sendMedia(requestId: string, senderId: string, file: Express.Multer.File): Promise<MessageDto> {
    const discard = () => unlink(join(CHAT_UPLOAD_DIR, file.filename)).catch(() => undefined);
    let ride;
    try {
      ride = await this.openRide(requestId, senderId);
    } catch (err) {
      await discard();
      throw err;
    }
    const isImage = CHAT_IMAGE_TYPES.has(file.mimetype);
    if (isImage && file.size > CHAT_IMAGE_MAX_MB * 1024 * 1024) {
      await discard();
      throw new BadRequestException(`Une photo ne doit pas dépasser ${CHAT_IMAGE_MAX_MB} Mo.`);
    }
    return this.create(requestId, senderId, ride, {
      kind: isImage ? 'IMAGE' : 'VIDEO',
      body: '',
      mediaPath: file.filename,
      mediaMime: file.mimetype,
      lat: null,
      lng: null,
    });
  }

  /** Fichier d'un lien signé encore valide. */
  /**
   * Nom du fichier et dossier, pour `res.sendFile(file, { root })` : avec un chemin absolu, Express répond 404
   * dès qu'un dossier du chemin commence par un point (API installée sous `.claude` ou `~/.local`, par exemple).
   */
  async mediaFile(token: string): Promise<{ root: string; file: string; mime: string }> {
    const messageId = await this.links.verify(token);
    if (!messageId) throw new NotFoundException('Ce lien a expiré. Rouvrez la conversation.');
    const m = await this.prisma.message.findUnique({ where: { id: messageId } });
    if (!m?.mediaPath || !m.mediaMime) throw new NotFoundException('Fichier introuvable.');
    return { root: CHAT_UPLOAD_DIR, file: m.mediaPath, mime: m.mediaMime };
  }
}
