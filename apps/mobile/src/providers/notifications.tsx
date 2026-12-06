import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { api } from '@/lib/api';
import { PUSH_TOKEN_KEY } from '@/lib/push-token';
import { storage } from '@/lib/storage';
import { useAuth } from './auth';

/**
 * Identifiant du projet Expo, créé par `eas init`. Sans lui, Expo ne délivre pas de jeton push :
 * l'application garde alors seulement le bandeau de notification interne (MessageBanner).
 */
function expoProjectId(): string | undefined {
  return Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

const pushAvailable = () => Platform.OS !== 'web' && Device.isDevice && !!expoProjectId();

if (Platform.OS !== 'web') {
  // Application au premier plan : pas de bannière système, le bandeau interne s'en charge déjà.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: false,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

async function registerPushToken(): Promise<void> {
  if (!pushAvailable()) return;
  if (Platform.OS === 'android') {
    // Android 13+ : la demande d'autorisation n'apparaît qu'une fois un canal créé.
    await Notifications.setNotificationChannelAsync('messages', {
      name: 'Messages',
      // Exporté par un « export * » en chaîne que la règle de lint ne suit pas (TypeScript le trouve bien).
      // eslint-disable-next-line import/namespace
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 200, 120, 200],
      lightColor: '#F2A900',
    });
  }
  const current = await Notifications.getPermissionsAsync();
  const status = current.granted ? 'granted' : (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: expoProjectId() });
  await api('/users/me/push-tokens', {
    method: 'POST',
    body: { token, platform: Platform.OS === 'ios' ? 'ios' : 'android' },
  });
  await storage.set(PUSH_TOKEN_KEY, token);
}

/** Ouvre la conversation ou la course correspondant à une notification touchée. */
function openFromNotification(response: Notifications.NotificationResponse | null | undefined) {
  const data = response?.notification.request.content.data as { type?: string; requestId?: string } | undefined;
  if (data?.type === 'message' && data.requestId) router.push(`/chat/${data.requestId}`);
  if (data?.type === 'request' && data.requestId) router.push(`/request/${data.requestId}`);
}

/**
 * Notifications push : enregistre l'appareil après la connexion et ouvre la bonne conversation
 * quand on touche une notification. Ne fait rien sur le web ni sans projet Expo lié.
 */
export function NotificationsBridge() {
  const { user } = useAuth();
  const userId = user?.id;
  const handled = useRef<string | null>(null);
  const lastResponse = Notifications.useLastNotificationResponse();

  useEffect(() => {
    if (!userId) return;
    registerPushToken().catch(() => undefined);
  }, [userId]);

  // Application lancée en touchant une notification.
  useEffect(() => {
    if (!userId || !lastResponse) return;
    const id = lastResponse.notification.request.identifier;
    if (handled.current === id) return;
    handled.current = id;
    openFromNotification(lastResponse);
  }, [userId, lastResponse]);

  // Notification touchée alors que l'application tourne en arrière-plan.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      if (handled.current === r.notification.request.identifier) return;
      handled.current = r.notification.request.identifier;
      openFromNotification(r);
    });
    return () => sub.remove();
  }, []);

  return null;
}
