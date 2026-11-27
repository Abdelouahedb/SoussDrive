import { Ionicons } from '@expo/vector-icons';
import {
  CHAT_IMAGE_MAX_MB,
  CHAT_VIDEO_MAX_MB,
  CHAT_VIDEO_MAX_SECONDS,
  CONTACT_STATUSES,
  type MessageDto,
} from '@soussdrive/shared';
import { useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MessageBubble } from '@/components/chat-bubbles';
import { Avatar, ErrorText, Loading, Stars, T, type IconName } from '@/components/ui';
import { useMessages, useRequest } from '@/hooks/api-hooks';
import { useCurrentLocation } from '@/hooks/use-location';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/providers/auth';
import { colors, fonts, radius, space } from '@/theme/tokens';

type Sending = 'text' | 'photo' | 'video' | 'location' | null;

const SENDING_LABEL: Record<Exclude<Sending, null | 'text'>, string> = {
  photo: 'Envoi de la photo…',
  video: 'Envoi de la vidéo…',
  location: 'Envoi de votre position…',
};

/** Messagerie entre le client et le conducteur : texte, photo, vidéo et position. */
export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const qc = useQueryClient();
  const ride = useRequest(id);
  const { data, isLoading } = useMessages(id);
  const loc = useCurrentLocation();
  const [text, setText] = useState('');
  const [sending, setSending] = useState<Sending>(null);
  const [tray, setTray] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<FlatList<MessageDto>>(null);

  const open = ride.data ? (CONTACT_STATUSES as readonly string[]).includes(ride.data.status) : false;
  const other = ride.data ? (ride.data.client.id === user?.id ? ride.data.driver : ride.data.client) : null;

  const append = (msg: MessageDto) =>
    qc.setQueryData<MessageDto[]>(['messages', id], (prev) =>
      prev?.some((m) => m.id === msg.id) ? prev : [...(prev ?? []), msg],
    );

  /** Envoie et affiche le message seulement une fois que le serveur l'a accepté. */
  const run = async (kind: Exclude<Sending, null>, task: () => Promise<MessageDto>, fallback: string) => {
    setSending(kind);
    setError(null);
    setTray(false);
    try {
      append(await task());
      return true;
    } catch (e) {
      setError(e instanceof ApiError ? e.message : fallback);
      return false;
    } finally {
      setSending(null);
    }
  };

  const sendText = async () => {
    const body = text.trim();
    // Entrée pressée deux fois de suite : un seul envoi.
    if (!body || sending) return;
    const ok = await run('text', () => api<MessageDto>(`/requests/${id}/messages`, { body: { body } }), 'Le message n’a pas été envoyé.');
    if (ok) setText('');
  };

  const uploadAsset = async (asset: ImagePicker.ImagePickerAsset) => {
    const isVideo = asset.type === 'video';
    const limit = isVideo ? CHAT_VIDEO_MAX_MB : CHAT_IMAGE_MAX_MB;
    if (asset.fileSize && asset.fileSize > limit * 1024 * 1024) {
      setError(isVideo ? `La vidéo dépasse ${limit} Mo. Choisissez une vidéo plus courte.` : `La photo dépasse ${limit} Mo.`);
      return;
    }
    const mime = asset.mimeType ?? (isVideo ? 'video/mp4' : 'image/jpeg');
    const name = asset.fileName ?? (isVideo ? 'video.mp4' : 'photo.jpg');
    const form = new FormData();
    if (Platform.OS === 'web') {
      form.append('file', await (await fetch(asset.uri)).blob(), name);
    } else {
      form.append('file', { uri: asset.uri, name, type: mime } as unknown as Blob);
    }
    await run(
      isVideo ? 'video' : 'photo',
      () => api<MessageDto>(`/requests/${id}/messages/media`, { form }),
      isVideo ? 'La vidéo n’a pas été envoyée.' : 'La photo n’a pas été envoyée.',
    );
  };

  const pickFromLibrary = async () => {
    setTray(false);
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      quality: 0.7,
      videoMaxDuration: CHAT_VIDEO_MAX_SECONDS,
    });
    if (!res.canceled && res.assets[0]) await uploadAsset(res.assets[0]);
  };

  const takePhoto = async () => {
    setTray(false);
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setError('Autorisez l’appareil photo dans les réglages pour prendre une photo.');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7 });
    if (!res.canceled && res.assets[0]) await uploadAsset(res.assets[0]);
  };

  const shareLocation = async () => {
    setTray(false);
    setError(null);
    const c = await loc.locate();
    if (!c) return; // le message d'erreur vient de loc.error, affiché sous la conversation
    await run(
      'location',
      () => api<MessageDto>(`/requests/${id}/messages`, { body: { location: { lat: c.lat, lng: c.lng } } }),
      'Votre position n’a pas été envoyée.',
    );
  };

  const busy = sending !== null || loc.loading;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.lime }} edges={['bottom']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={90}
      >
        {other && ride.data ? (
          <View style={styles.header}>
            <Pressable
              onPress={() => router.push({ pathname: '/person/[id]', params: { id: other.id, ride: id } })}
              accessibilityRole="button"
              accessibilityLabel={`Voir le profil de ${other.fullName} et la course`}
              style={({ pressed }) => [styles.headerMain, pressed && { opacity: 0.7 }]}
            >
              <Avatar name={other.fullName} size={42} />
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="bodyStrong" numberOfLines={1}>
                  {other.fullName}
                </T>
                <View style={styles.headerMeta}>
                  <Stars value={other.ratingAvg} count={other.ratingCount} size={12} />
                  <T variant="caption" color={colors.stone} numberOfLines={1} style={{ flexShrink: 1 }}>
                    {other.vehicle ? `${other.vehicle.model}, ${other.vehicle.plate}` : 'Passager'}
                  </T>
                </View>
                <T variant="caption" color={colors.stone} numberOfLines={1}>
                  {ride.data.origin.label} → {ride.data.destination.label}
                </T>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.stoneLight} />
            </Pressable>
            {ride.data.counterpartPhone ? (
              <Pressable
                onPress={() => Linking.openURL(`tel:${ride.data!.counterpartPhone}`)}
                accessibilityRole="button"
                accessibilityLabel={`Appeler ${other.fullName}`}
                hitSlop={6}
                style={styles.call}
              >
                <Ionicons name="call" size={20} color={colors.white} />
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {isLoading ? <Loading /> : null}
        <FlatList
          ref={list}
          data={data ?? []}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: space.lg, gap: space.sm, flexGrow: 1 }}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
          ListEmptyComponent={
            !isLoading ? (
              <T variant="small" color={colors.stone} style={{ textAlign: 'center', marginTop: space.xl }}>
                Écrivez, envoyez une photo ou partagez votre position pour convenir du point de rendez-vous.
              </T>
            ) : undefined
          }
          renderItem={({ item }) => <MessageBubble message={item} mine={item.senderId === user?.id} />}
        />
        {loc.loading || (sending && sending !== 'text') ? (
          <View style={styles.status}>
            <ActivityIndicator color={colors.ink} size="small" />
            <T variant="small" color={colors.stone}>
              {loc.loading ? 'Recherche de votre position…' : SENDING_LABEL[sending as Exclude<Sending, null | 'text'>]}
            </T>
          </View>
        ) : null}
        {error || loc.error ? (
          <View style={{ paddingHorizontal: space.lg, paddingBottom: space.xs }}>
            <ErrorText>{error ?? loc.error}</ErrorText>
          </View>
        ) : null}
        {open ? (
          <View style={styles.footer}>
            {tray ? (
              <View style={styles.tray}>
                <TrayButton icon="images" label="Photo ou vidéo" onPress={pickFromLibrary} disabled={busy} />
                {Platform.OS !== 'web' ? (
                  <TrayButton icon="camera" label="Appareil photo" onPress={takePhoto} disabled={busy} />
                ) : null}
                <TrayButton icon="location" label="Ma position" onPress={shareLocation} disabled={busy} />
              </View>
            ) : null}
            <View style={styles.composer}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tray ? 'Fermer les pièces jointes' : 'Ajouter une photo, une vidéo ou votre position'}
                accessibilityState={{ expanded: tray }}
                onPress={() => setTray((t) => !t)}
                style={[styles.round, styles.plus, tray && styles.plusOpen]}
              >
                <Ionicons name={tray ? 'close' : 'add'} size={24} color={tray ? colors.white : colors.ink} />
              </Pressable>
              <TextInput
                value={text}
                onChangeText={setText}
                onFocus={() => setTray(false)}
                placeholder="Votre message"
                placeholderTextColor={colors.stoneLight}
                accessibilityLabel="Votre message"
                style={styles.input}
                multiline
                maxLength={1000}
                // Téléphone : la touche du clavier devient « Envoyer » et le clavier reste ouvert.
                returnKeyType="send"
                submitBehavior="submit"
                onSubmitEditing={() => void sendText()}
                // Web : Entrée envoie, Maj + Entrée ajoute une ligne.
                onKeyPress={(e) => {
                  const ne = e.nativeEvent as { key: string; shiftKey?: boolean };
                  if (Platform.OS === 'web' && ne.key === 'Enter' && !ne.shiftKey) {
                    e.preventDefault();
                    void sendText();
                  }
                }}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Envoyer"
                onPress={sendText}
                disabled={busy || !text.trim()}
                style={[styles.round, styles.send, (busy || !text.trim()) && { opacity: 0.4 }]}
              >
                <Ionicons name="arrow-up" size={22} color={colors.ink} />
              </Pressable>
            </View>
          </View>
        ) : ride.data ? (
          <T variant="small" color={colors.stone} style={{ padding: space.lg, textAlign: 'center' }}>
            La messagerie est fermée pour cette course.
          </T>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function TrayButton({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.trayItem, pressed && { opacity: 0.7 }, disabled && { opacity: 0.4 }]}
    >
      <View style={styles.trayIcon}>
        <Ionicons name={icon} size={22} color={colors.ink} />
      </View>
      <T variant="caption" style={{ textAlign: 'center' }}>
        {label}
      </T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  headerMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52 },
  headerMeta: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  call: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.sm },
  footer: { borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.surface },
  tray: { flexDirection: 'row', justifyContent: 'space-around', paddingTop: space.md, paddingHorizontal: space.md },
  trayItem: { alignItems: 'center', gap: 6, width: 96 },
  trayIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.saffronSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, padding: space.md },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  plus: { backgroundColor: colors.lime },
  plusOpen: { backgroundColor: colors.ink },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderRadius: radius.lg,
    backgroundColor: colors.lime,
    paddingHorizontal: space.lg,
    paddingTop: 11,
    paddingBottom: 11,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
  },
  send: { backgroundColor: colors.saffron },
});
