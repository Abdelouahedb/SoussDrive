import type { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import type { SFSymbol } from 'expo-symbols';

export type IoniconName = ComponentProps<typeof Ionicons>['name'];

/** Un onglet, décrit une fois pour les deux barres (native iOS et maison Android/web). */
export interface TabDef {
  /** Nom du fichier de l'écran dans le dossier du rôle (index, requests, profile…). */
  name: string;
  title: string;
  /** Icône Ionicons (Android et web). La version « -outline » sert pour l'état inactif. */
  icon: IoniconName;
  /** Symbole SF (iOS) : contour quand l'onglet est inactif, plein quand il est actif. */
  sf: { default: SFSymbol; selected: SFSymbol };
  /** Nombre d'éléments qui attendent une action (offres reçues, course à démarrer…). */
  badge?: number;
}

/** « 9+ » au-delà de 9, rien à 0. */
export function badgeText(n: number | undefined): string | null {
  if (!n || n <= 0) return null;
  return n > 9 ? '9+' : String(n);
}
