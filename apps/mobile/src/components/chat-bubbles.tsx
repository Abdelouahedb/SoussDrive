import { Ionicons } from '@expo/vector-icons';
import type { MessageDto } from '@soussdrive/shared';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useState } from 'react';
import { Linking, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { API_URL } from '@/lib/config';
import { formatTime } from '@/lib/format';
import { colors, radius, space } from '@/theme/tokens';
import { T } from './ui';

const MEDIA_W = 230;
const MEDIA_H = 260;

const mediaUri = (m: MessageDto) => (m.media ? `${API_URL}${m.media.url}` : '');

/** Une bulle de la messagerie : texte, photo, vidéo ou position. */
export function MessageBubble({ message, mine }: { message: MessageDto; mine: boolean }) {
  const time = (
    <T variant="caption" color={mine ? '#C9D1E3' : colors.stoneLight} style={{ alignSelf: 'flex-end' }}>
      {formatTime(message.createdAt)}
    </T>
  );

  if (message.kind === 'IMAGE' && message.media) {
    return (
      <View style={[styles.mediaBubble, mine ? styles.mine : styles.theirs]}>
        <PhotoMessage uri={mediaUri(message)} />
        <View style={styles.mediaTime}>{time}</View>
      </View>
    );
  }
  if (message.kind === 'VIDEO' && message.media) {
    return (
      <View style={[styles.mediaBubble, mine ? styles.mine : styles.theirs]}>
        <VideoMessage uri={mediaUri(message)} />
        <View style={styles.mediaTime}>{time}</View>
      </View>
    );
  }
  if (message.kind === 'LOCATION' && message.location) {
    return (
      <View style={[styles.bubble, mine ? styles.mine : styles.theirs, { gap: space.sm, width: MEDIA_W + 8 }]}>
        <LocationMessage message={message} mine={mine} />
        {time}
      </View>
    );
  }
  return (
    <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
      <T variant="body" color={mine ? colors.white : colors.ink}>
        {message.body}
      </T>
      {time}
    </View>
  );
}

/** Photo : vignette dans la conversation, plein écran au toucher. */
function PhotoMessage({ uri }: { uri: string }) {
  const [full, setFull] = useState(false);
  return (
    <>
      <Pressable onPress={() => setFull(true)} accessibilityRole="imagebutton" accessibilityLabel="Photo, toucher pour agrandir">
        <Image source={{ uri }} style={styles.media} contentFit="cover" transition={150} />
      </Pressable>
      <Modal visible={full} transparent animationType="fade" onRequestClose={() => setFull(false)}>
        <SafeAreaProvider>
          <SafeAreaView style={styles.viewer}>
            <View style={styles.viewerBar}>
              <Pressable onPress={() => setFull(false)} accessibilityRole="button" accessibilityLabel="Fermer" hitSlop={12}>
                <Ionicons name="close" size={30} color={colors.white} />
              </Pressable>
            </View>
            <Image source={{ uri }} style={{ flex: 1 }} contentFit="contain" />
          </SafeAreaView>
        </SafeAreaProvider>
      </Modal>
    </>
  );
}

/**
 * Vidéo : un aperçu avec un bouton de lecture ; le lecteur n'est créé qu'au toucher,
 * pour ne pas charger toutes les vidéos d'une longue conversation.
 */
function VideoMessage({ uri }: { uri: string }) {
  const [playing, setPlaying] = useState(false);
  if (!playing) {
    return (
      <Pressable
        onPress={() => setPlaying(true)}
        accessibilityRole="button"
        accessibilityLabel="Lire la vidéo"
        style={[styles.media, styles.videoCover]}
      >
        <View style={styles.play}>
          <Ionicons name="play" size={28} color={colors.ink} style={{ marginLeft: 3 }} />
        </View>
        <T variant="caption" color={colors.white}>
          Vidéo
        </T>
      </Pressable>
    );
  }
  return <VideoPlayer uri={uri} />;
}

function VideoPlayer({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
    p.play();
  });
  return <VideoView player={player} style={styles.media} contentFit="contain" nativeControls />;
}

/** Ouvre la position dans l'application de cartes du téléphone. */
function openInMaps(lat: number, lng: number, label: string) {
  const q = encodeURIComponent(label || 'Position partagée');
  const url =
    Platform.OS === 'ios'
      ? `https://maps.apple.com/?ll=${lat},${lng}&q=${q}`
      : Platform.OS === 'android'
        ? `geo:${lat},${lng}?q=${lat},${lng}(${q})`
        : `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;
  void Linking.openURL(url);
}

function LocationMessage({ message, mine }: { message: MessageDto; mine: boolean }) {
  const { lat, lng } = message.location!;
  const fg = mine ? colors.white : colors.ink;
  return (
    <>
      <View style={styles.locHead}>
        <View style={[styles.pin, { backgroundColor: mine ? colors.saffron : colors.ink }]}>
          <Ionicons name="location" size={18} color={mine ? colors.ink : colors.white} />
        </View>
        <View style={{ flex: 1 }}>
          <T variant="smallStrong" color={fg}>
            Position partagée
          </T>
          <T variant="small" color={mine ? '#C9D1E3' : colors.stone}>
            {message.body || `${lat.toFixed(5)}, ${lng.toFixed(5)}`}
          </T>
        </View>
      </View>
      <Pressable
        onPress={() => openInMaps(lat, lng, message.body)}
        accessibilityRole="button"
        style={({ pressed }) => [styles.locButton, { borderColor: mine ? '#3A4A6E' : colors.line }, pressed && { opacity: 0.8 }]}
      >
        <Ionicons name="navigate" size={16} color={fg} />
        <T variant="smallStrong" color={fg}>
          Ouvrir dans {Platform.OS === 'ios' ? 'Plans' : 'Maps'}
        </T>
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  bubble: { maxWidth: '80%', borderRadius: radius.lg, paddingHorizontal: space.md, paddingVertical: space.sm, gap: 2 },
  mediaBubble: { borderRadius: radius.lg, padding: 4, gap: 2 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.ink, borderBottomRightRadius: 4 },
  theirs: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surface,
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: colors.line,
  },
  media: { width: MEDIA_W, height: MEDIA_H, borderRadius: radius.md, backgroundColor: colors.inkSoft },
  mediaTime: { paddingHorizontal: space.sm, paddingBottom: 2 },
  videoCover: { alignItems: 'center', justifyContent: 'center', gap: space.sm },
  play: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locHead: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  pin: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  locButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 40,
    borderRadius: radius.pill,
    borderWidth: 1.5,
  },
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.95)' },
  viewerBar: { flexDirection: 'row', justifyContent: 'flex-end', padding: space.lg },
});
