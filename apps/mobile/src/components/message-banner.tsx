import { Ionicons } from '@expo/vector-icons';
import { messagePreview, type MessageDto } from '@soussdrive/shared';
import * as Haptics from 'expo-haptics';
import { router, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIncomingMessage } from '@/providers/realtime';
import { colors, radius, space } from '@/theme/tokens';
import { Avatar, T } from './ui';

/** Durée d'affichage du bandeau. */
const VISIBLE_MS = 4500;

const KIND_ICON = { IMAGE: 'image', VIDEO: 'videocam', LOCATION: 'location', TEXT: null } as const;

/**
 * Notification dans l'application : quand un message arrive et qu'on n'est pas dans cette conversation,
 * un bandeau descend en haut de l'écran. Le toucher ouvre la conversation.
 * Fonctionne partout (Expo Go, web), contrairement aux notifications push.
 */
export function MessageBanner() {
  const { incoming, dismiss } = useIncomingMessage();
  const pathname = usePathname();
  // Déjà dans la conversation : le message s'affiche directement, pas besoin de bandeau.
  const shown = incoming && pathname !== `/chat/${incoming.requestId}` ? incoming : null;

  if (!shown) return null;
  // La clé recrée le bandeau (et relance son minuteur) à chaque nouveau message.
  return <Banner key={shown.id} message={shown} onClose={dismiss} />;
}

function Banner({ message, onClose }: { message: MessageDto; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [y] = useState(() => new Animated.Value(-140));

  useEffect(() => {
    if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled) return;
      if (reduce) y.setValue(0);
      else Animated.spring(y, { toValue: 0, useNativeDriver: Platform.OS !== 'web', bounciness: 4 }).start();
    });
    AccessibilityInfo.announceForAccessibility(`Nouveau message de ${message.senderName}`);
    const t = setTimeout(onClose, VISIBLE_MS);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [y, onClose, message.senderName]);

  const open = () => {
    onClose();
    router.push(`/chat/${message.requestId}`);
  };
  const icon = KIND_ICON[message.kind];

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.wrap, { top: insets.top + space.sm, transform: [{ translateY: y }] }]}
    >
      {/* Deux boutons côte à côte (et non imbriqués) : ouvrir la conversation, ou fermer. */}
      <View style={styles.card}>
        <Pressable
          onPress={open}
          accessibilityRole="button"
          accessibilityLabel={`Message de ${message.senderName} : ${messagePreview(message.kind, message.body)}. Ouvrir la conversation`}
          style={({ pressed }) => [styles.open, pressed && { opacity: 0.85 }]}
        >
          <Avatar name={message.senderName} size={40} />
          <View style={{ flex: 1, gap: 2 }}>
            <T variant="smallStrong" color={colors.white} numberOfLines={1}>
              {message.senderName}
            </T>
            <View style={styles.preview}>
              {icon ? <Ionicons name={icon} size={14} color="#C9D1E3" /> : null}
              <T variant="small" color="#C9D1E3" numberOfLines={2} style={{ flexShrink: 1 }}>
                {messagePreview(message.kind, message.body)}
              </T>
            </View>
          </View>
        </Pressable>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Fermer" hitSlop={10}>
          <Ionicons name="close" size={20} color="#C9D1E3" />
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: space.md, right: space.md, zIndex: 1000, alignItems: 'center' },
  card: {
    width: '100%',
    maxWidth: 520,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.ink,
    borderRadius: radius.lg,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  open: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  preview: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
