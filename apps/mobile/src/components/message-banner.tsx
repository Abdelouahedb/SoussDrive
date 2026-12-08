import { Ionicons } from '@expo/vector-icons';
import { messagePreview, type ReturnReminderDto } from '@soussdrive/shared';
import * as Haptics from 'expo-haptics';
import { router, usePathname } from 'expo-router';
import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIncomingMessage, useReturnReminder } from '@/providers/realtime';
import { colors, radius, space } from '@/theme/tokens';
import { Avatar, T } from './ui';

/** Durée d'affichage du bandeau. */
const VISIBLE_MS = 4500;

const KIND_ICON = { IMAGE: 'image', VIDEO: 'videocam', LOCATION: 'location', TEXT: null } as const;

/**
 * Notifications dans l'application : un bandeau descend en haut de l'écran pour un message reçu
 * (hors de cette conversation) ou pour le rappel de l'heure du retour d'une excursion.
 * Le toucher ouvre la conversation ou la course. Fonctionne partout (Expo Go, web), contrairement au push.
 */
export function MessageBanner() {
  return (
    <>
      <IncomingMessageBanner />
      <ReturnReminderBanner />
    </>
  );
}

function IncomingMessageBanner() {
  const { incoming, dismiss } = useIncomingMessage();
  const pathname = usePathname();
  // Déjà dans la conversation : le message s'affiche directement, pas besoin de bandeau.
  const shown = incoming && pathname !== `/chat/${incoming.requestId}` ? incoming : null;

  if (!shown) return null;
  const icon = KIND_ICON[shown.kind];
  const preview = messagePreview(shown.kind, shown.body);
  // La clé recrée le bandeau (et relance son minuteur) à chaque nouveau message.
  return (
    <NotificationBanner
      key={shown.id}
      leading={<Avatar name={shown.senderName} size={40} />}
      title={shown.senderName}
      body={preview}
      bodyIcon={icon}
      openLabel={`Message de ${shown.senderName} : ${preview}. Ouvrir la conversation`}
      announcement={`Nouveau message de ${shown.senderName}`}
      onOpen={() => router.push(`/chat/${shown.requestId}`)}
      onClose={dismiss}
    />
  );
}

function ReturnReminderBanner() {
  const { reminder, dismiss } = useReturnReminder();
  const pathname = usePathname();
  // Rappel déjà vu sur l'écran de la course : il ne doit pas surgir quand on quitte cet écran.
  const [seen, setSeen] = useState<ReturnReminderDto | null>(null);
  // Déjà sur l'écran de la course : l'étape et l'heure du retour y sont affichées.
  const onRideScreen = reminder !== null && pathname === `/request/${reminder.requestId}`;
  if (onRideScreen && seen !== reminder) setSeen(reminder);
  if (!reminder || onRideScreen || seen === reminder) return null;
  return (
    <NotificationBanner
      key={`${reminder.requestId}:${reminder.text}`}
      leading={
        <View style={styles.reminderIcon}>
          <Ionicons name="alarm" size={22} color={colors.ink} />
        </View>
      }
      title="Retour de l’excursion"
      body={reminder.text}
      openLabel={`${reminder.text} Ouvrir la course`}
      announcement={reminder.text}
      onOpen={() => router.push(`/request/${reminder.requestId}`)}
      onClose={dismiss}
    />
  );
}

/** Présentation commune des bandeaux : deux boutons côte à côte (ouvrir, fermer), disparition automatique. */
function NotificationBanner({
  leading,
  title,
  body,
  bodyIcon,
  openLabel,
  announcement,
  onOpen,
  onClose,
}: {
  leading: ReactNode;
  title: string;
  body: string;
  bodyIcon?: ComponentProps<typeof Ionicons>['name'] | null;
  openLabel: string;
  announcement: string;
  onOpen: () => void;
  onClose: () => void;
}) {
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
    AccessibilityInfo.announceForAccessibility(announcement);
    const t = setTimeout(onClose, VISIBLE_MS);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [y, onClose, announcement]);

  const open = () => {
    onClose();
    onOpen();
  };

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.wrap, { top: insets.top + space.sm, transform: [{ translateY: y }] }]}
    >
      <View style={styles.card}>
        <Pressable
          onPress={open}
          accessibilityRole="button"
          accessibilityLabel={openLabel}
          style={({ pressed }) => [styles.open, pressed && { opacity: 0.85 }]}
        >
          {leading}
          <View style={{ flex: 1, gap: 2 }}>
            <T variant="smallStrong" color={colors.white} numberOfLines={1}>
              {title}
            </T>
            <View style={styles.preview}>
              {bodyIcon ? <Ionicons name={bodyIcon} size={14} color="#C9D1E3" /> : null}
              <T variant="small" color="#C9D1E3" numberOfLines={2} style={{ flexShrink: 1 }}>
                {body}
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
  reminderIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.saffron,
  },
});
