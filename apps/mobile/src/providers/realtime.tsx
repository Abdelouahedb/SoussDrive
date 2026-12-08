import { SocketEvent, type MessageDto, type ReturnReminderDto } from '@soussdrive/shared';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { io } from 'socket.io-client';
import { session } from '@/lib/api';
import { API_URL } from '@/lib/config';
import { useAuth } from './auth';

interface IncomingState {
  /** Dernier message reçu d'une autre personne, affiché dans le bandeau de notification. */
  incoming: MessageDto | null;
  dismiss(): void;
}

const IncomingContext = createContext<IncomingState>({ incoming: null, dismiss: () => undefined });

/** Dernier message reçu pendant que l'application est ouverte (voir MessageBanner). */
export const useIncomingMessage = () => useContext(IncomingContext);

interface ReminderState {
  /** Dernier rappel d'heure de retour d'excursion, affiché dans un bandeau. */
  reminder: ReturnReminderDto | null;
  dismiss(): void;
}

const ReminderContext = createContext<ReminderState>({ reminder: null, dismiss: () => undefined });

/** Dernier rappel du retour d'une excursion reçu pendant que l'application est ouverte. */
export const useReturnReminder = () => useContext(ReminderContext);

/**
 * Écoute le serveur en temps réel et rafraîchit les données concernées :
 * nouvelles demandes pour les conducteurs, offres et changements de statut pour les clients, messages.
 */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [incoming, setIncoming] = useState<MessageDto | null>(null);
  const dismiss = useCallback(() => setIncoming(null), []);
  const [reminder, setReminder] = useState<ReturnReminderDto | null>(null);
  const dismissReminder = useCallback(() => setReminder(null), []);
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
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
    // Solde du conducteur modifié (commission prélevée ou ajustement admin).
    socket.on(SocketEvent.WALLET_UPDATED, () => {
      void qc.invalidateQueries({ queryKey: ['wallet'] });
      void qc.invalidateQueries({ queryKey: ['earnings'] });
    });
    socket.on(SocketEvent.MESSAGE_NEW, (m: MessageDto) => {
      qc.setQueryData<MessageDto[]>(['messages', m.requestId], (prev) =>
        prev && !prev.some((x) => x.id === m.id) ? [...prev, m] : prev,
      );
      // Nos propres messages reviennent aussi par le temps réel : seuls ceux des autres notifient.
      if (m.senderId !== userId) setIncoming(m);
    });
    socket.on(SocketEvent.RETURN_REMINDER, (p: ReturnReminderDto) => {
      setReminder(p);
      refreshRequest(p);
    });
    // Le serveur coupe la connexion si le jeton a expiré : on réessaie avec le jeton rafraîchi.
    socket.on('disconnect', (reason) => {
      if (reason === 'io server disconnect') setTimeout(() => socket.connect(), 3000);
    });

    return () => {
      socket.disconnect();
    };
  }, [userId, qc]);

  // Déconnexion : plus de bandeau en attente.
  const visible = userId ? incoming : null;
  const value = useMemo(() => ({ incoming: visible, dismiss }), [visible, dismiss]);
  const visibleReminder = userId ? reminder : null;
  const reminderValue = useMemo(() => ({ reminder: visibleReminder, dismiss: dismissReminder }), [visibleReminder, dismissReminder]);
  return (
    <IncomingContext.Provider value={value}>
      <ReminderContext.Provider value={reminderValue}>{children}</ReminderContext.Provider>
    </IncomingContext.Provider>
  );
}
