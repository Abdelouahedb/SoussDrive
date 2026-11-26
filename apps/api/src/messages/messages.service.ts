import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { CONTACT_STATUSES, SocketEvent, type MessageDto } from '@soussdrive/shared';
import { toMessage } from '../common/mappers.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';

/** Messagerie entre le client et le conducteur choisi, pour organiser la course. */
@Injectable()
export class MessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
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

  async list(requestId: string, userId: string): Promise<MessageDto[]> {
    await this.participants(requestId, userId);
    const rows = await this.prisma.message.findMany({
      where: { requestId },
      orderBy: { createdAt: 'asc' },
      take: 500,
    });
    return rows.map(toMessage);
  }

  async send(requestId: string, senderId: string, body: string): Promise<MessageDto> {
    const ride = await this.participants(requestId, senderId);
    if (!(CONTACT_STATUSES as readonly string[]).includes(ride.status)) {
      throw new ConflictException('La messagerie est fermée pour cette course.');
    }
    const msg = toMessage(await this.prisma.message.create({ data: { requestId, senderId, body } }));
    const recipient = senderId === ride.clientId ? ride.driverId : ride.clientId;
    this.realtime.toUsers([recipient, senderId], SocketEvent.MESSAGE_NEW, msg);
    return msg;
  }
}
