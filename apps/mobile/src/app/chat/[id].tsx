import { Ionicons } from '@expo/vector-icons';
import { CONTACT_STATUSES, type MessageDto } from '@soussdrive/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ErrorText, Loading, T } from '@/components/ui';
import { useMessages, useRequest } from '@/hooks/api-hooks';
import { api, ApiError } from '@/lib/api';
import { formatTime } from '@/lib/format';
import { useAuth } from '@/providers/auth';
import { colors, fonts, radius, space } from '@/theme/tokens';

/** Messagerie entre le client et le conducteur pour organiser le rendez-vous. */
export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const qc = useQueryClient();
  const ride = useRequest(id);
  const { data, isLoading } = useMessages(id);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<FlatList<MessageDto>>(null);

  const open = ride.data ? (CONTACT_STATUSES as readonly string[]).includes(ride.data.status) : false;
  const other = ride.data ? (ride.data.client.id === user?.id ? ride.data.driver : ride.data.client) : null;

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setSending(true);
    setError(null);
    try {
      const msg = await api<MessageDto>(`/requests/${id}/messages`, { body: { body } });
      qc.setQueryData<MessageDto[]>(['messages', id], (prev) =>
        prev?.some((m) => m.id === msg.id) ? prev : [...(prev ?? []), msg],
      );
      setText('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Le message n’a pas été envoyé.');
    } finally {
      setSending(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.lime }} edges={['bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
        {other ? (
          <T variant="small" color={colors.stone} style={{ paddingHorizontal: space.lg, paddingTop: space.sm }}>
            Conversation avec {other.fullName}
          </T>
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
                Écrivez pour convenir du point de rendez-vous.
              </T>
            ) : undefined
          }
          renderItem={({ item }) => {
            const mine = item.senderId === user?.id;
            return (
              <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
                <T variant="body" color={mine ? colors.white : colors.ink}>
                  {item.body}
                </T>
                <T variant="caption" color={mine ? '#C9D1E3' : colors.stoneLight} style={{ alignSelf: 'flex-end' }}>
                  {formatTime(item.createdAt)}
                </T>
              </View>
            );
          }}
        />
        {error ? (
          <View style={{ paddingHorizontal: space.lg }}>
            <ErrorText>{error}</ErrorText>
          </View>
        ) : null}
        {open ? (
          <View style={styles.composer}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Votre message"
              placeholderTextColor={colors.stoneLight}
              accessibilityLabel="Votre message"
              style={styles.input}
              multiline
              maxLength={1000}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Envoyer"
              onPress={send}
              disabled={sending || !text.trim()}
              style={[styles.send, (sending || !text.trim()) && { opacity: 0.4 }]}
            >
              <Ionicons name="arrow-up" size={22} color={colors.ink} />
            </Pressable>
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

const styles = StyleSheet.create({
  bubble: { maxWidth: '80%', borderRadius: radius.lg, paddingHorizontal: space.md, paddingVertical: space.sm, gap: 2 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.ink, borderBottomRightRadius: 4 },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.surface, borderBottomLeftRadius: 4, borderWidth: 1, borderColor: colors.line },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.sm,
    padding: space.md,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.surface,
  },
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
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.saffron, alignItems: 'center', justifyContent: 'center' },
});
