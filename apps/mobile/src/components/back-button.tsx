import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable } from 'react-native';
import { colors } from '@/theme/tokens';

/**
 * Bouton retour de l'en-tête, utilisé quand la pile n'a pas d'écran précédent
 * (page rechargée sur le web, ouverture depuis une notification…) et pour fermer une fenêtre.
 * S'il n'y a rien derrière, on revient à l'accueil de son espace.
 */
export function BackButton({ icon = 'chevron-back', fallback = '/' }: { icon?: 'chevron-back' | 'close'; fallback?: '/' | '/welcome' }) {
  return (
    <Pressable
      onPress={() => (router.canGoBack() ? router.back() : router.replace(fallback))}
      accessibilityRole="button"
      accessibilityLabel={icon === 'close' ? 'Fermer' : 'Retour'}
      hitSlop={12}
      style={({ pressed }) => ({ padding: 4, marginLeft: -4, opacity: pressed ? 0.5 : 1 })}
    >
      <Ionicons name={icon} size={icon === 'close' ? 26 : 28} color={colors.ink} />
    </Pressable>
  );
}
