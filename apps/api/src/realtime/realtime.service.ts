import { Injectable } from '@nestjs/common';
import type { SocketEvent } from '@soussdrive/shared';
import { DRIVERS_ROOM, RealtimeGateway, userRoom } from './realtime.gateway.js';

/** Envoie des événements aux applications connectées. Les données détaillées sont relues via l'API REST. */
@Injectable()
export class RealtimeService {
  constructor(private readonly gateway: RealtimeGateway) {}

  toUsers(userIds: (string | null | undefined)[], event: SocketEvent, payload: unknown) {
    const server = this.gateway.server;
    if (!server) return;
    const rooms = [...new Set(userIds.filter((id): id is string => !!id))].map(userRoom);
    if (rooms.length) server.to(rooms).emit(event, payload);
  }

  toDrivers(event: SocketEvent, payload: unknown) {
    this.gateway.server?.to(DRIVERS_ROOM).emit(event, payload);
  }
}
