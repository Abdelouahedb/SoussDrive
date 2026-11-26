import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  type OnGatewayConnection,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { config } from '../config.js';
import type { AccessPayload } from '../common/auth.guard.js';

export const userRoom = (userId: string) => `user:${userId}`;
export const DRIVERS_ROOM = 'drivers';

/**
 * Canal temps réel. L'app se connecte avec son jeton d'accès (`auth: { token }`) :
 * chaque utilisateur rejoint sa salle personnelle, les conducteurs rejoignent aussi la salle « drivers »
 * pour voir apparaître les nouvelles demandes.
 */
@WebSocketGateway({ cors: { origin: '*' } })
export class RealtimeGateway implements OnGatewayConnection {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(private readonly jwt: JwtService) {}

  async handleConnection(socket: Socket) {
    const token = socket.handshake.auth?.token as string | undefined;
    try {
      if (!token) throw new Error('missing token');
      const payload = await this.jwt.verifyAsync<AccessPayload>(token, { secret: config.jwtAccessSecret });
      await socket.join(userRoom(payload.sub));
      if (payload.role === 'DRIVER') await socket.join(DRIVERS_ROOM);
    } catch {
      this.logger.debug('Connexion temps réel refusée : jeton absent ou invalide');
      socket.disconnect(true);
    }
  }
}
