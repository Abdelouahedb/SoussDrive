import { api } from './api';
import { storage } from './storage';

/** Clé de stockage du jeton push enregistré pour cet appareil. */
export const PUSH_TOKEN_KEY = 'soussdrive.pushToken';

/** Retire le jeton de cet appareil du compte : à appeler juste avant la déconnexion. */
export async function unregisterPushToken(): Promise<void> {
  const token = await storage.get(PUSH_TOKEN_KEY);
  if (!token) return;
  try {
    await api('/users/me/push-tokens', { method: 'DELETE', body: { token } });
  } catch {
    // Le serveur oubliera le jeton tout seul quand Expo le signalera comme inactif.
  }
  await storage.remove(PUSH_TOKEN_KEY);
}
