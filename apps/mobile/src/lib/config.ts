import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Adresse de l'API.
 * 1. EXPO_PUBLIC_API_URL si elle est définie (fichier .env de l'app) ;
 * 2. sinon l'ordinateur qui sert le bundle Expo (même réseau Wi-Fi), port 3000.
 */
function resolveApiUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');

  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return `${window.location.protocol}//${window.location.hostname}:3000`;
  }
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (host && host !== 'localhost' && host !== '127.0.0.1') return `http://${host}:3000`;
  // Émulateur Android : l'ordinateur hôte est joignable via 10.0.2.2.
  return Platform.OS === 'android' ? 'http://10.0.2.2:3000' : 'http://localhost:3000';
}

export const API_URL = resolveApiUrl();
