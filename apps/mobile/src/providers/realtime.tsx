import { SocketEvent, type MessageDto } from '@soussdrive/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, type ReactNode } from 'react';
import { io } from 'socket.io-client';
import { session } from '@/lib/api';
import { API_URL } from '@/lib/config';
import { useAuth } from './auth';

/**
 * Écoute le serveur en temps réel et rafraîchit les données concernées :
 * nouvelles demandes pour les conducteurs, offres et changements de statut pour les clients, messages.
 */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const qc = useQueryClient();

  useEffect(() => {
    if (!user) return;
    const socket = io(API_URL, {
      transports: ['websocket'],
      auth: (cb) => cb({ token: session.accessToken }),
      reconnectionDelayMax: 10_000,
    });

    const refreshRequest = (p: { requestId?: string }) => {
      if (p?.requestId) void qc.invalidateQueries({ queryKey: ['request', p.requestId] });
      void qc.invalidateQueries({ queryKey: ['requests'] });
    };
    socket.on(SocketEvent.REQUEST_NEW, refreshRequest);
    socket.on(SocketEvent.REQUEST_UPDATED, refreshRequest);
    socket.on(SocketEvent.OFFER_NEW, refreshRequest);
    socket.on(SocketEvent.OFFER_UPDATED, refreshRequest);
    // Position du conducteur : seule la fiche de la course est relue.
    socket.on(SocketEvent.DRIVER_LOCATION, (p: { requestId: string }) => {
      void qc.invalidateQueries({ queryKey: ['request', p.requestId], exact: true });
    });
    socket.on(SocketEvent.MESSAGE_NEW, (m: MessageDto) => {
      qc.setQueryData<MessageDto[]>(['messages', m.requestId], (prev) =>
        prev && !prev.some((x) => x.id === m.id) ? [...prev, m] : prev,
      );
    });
    // Le serveur coupe la connexion si le jeton a expiré : on réessaie avec le jeton rafraîchi.
    socket.on('disconnect', (reason) => {
      if (reason === 'io server disconnect') setTimeout(() => socket.connect(), 3000);
    });

    return () => {
      socket.disconnect();
    };
  }, [user, qc]);

  return <>{children}</>;
}
