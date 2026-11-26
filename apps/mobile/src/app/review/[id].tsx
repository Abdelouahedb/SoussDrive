import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { PersonRow } from '@/components/ride';
import { Button, ErrorText, Field, Loading, Screen, T } from '@/components/ui';
import { useRequest, useRequestAction } from '@/hooks/api-hooks';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/providers/auth';
import { colors, space } from '@/theme/tokens';

const LABELS = ['', 'Très mauvaise', 'Décevante', 'Correcte', 'Bonne', 'Excellente'];

/** Notation mutuelle après une course confirmée. */
export default function Review() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const { data: r, isLoading } = useRequest(id);
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const send = useRequestAction(
    () => api(`/requests/${id}/review`, { body: { stars, comment: comment.trim() || undefined } }),
    id,
  );

  if (isLoading || !r) return <Loading />;
  const target = r.client.id === user?.id ? r.driver : r.client;
  if (!target) return null;

  return (
    <Screen edges={[]}>
      <T variant="h2">Comment s’est passée la course ?</T>
      <PersonRow person={target} />
      <View style={styles.stars} accessibilityRole="radiogroup" accessibilityLabel="Note sur 5">
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable
            key={n}
            accessibilityRole="radio"
            accessibilityLabel={`${n} étoile${n > 1 ? 's' : ''}`}
            accessibilityState={{ checked: stars === n }}
            onPress={() => setStars(n)}
            hitSlop={6}
          >
            <Ionicons name={n <= stars ? 'star' : 'star-outline'} size={40} color={n <= stars ? colors.saffron : colors.stoneLight} />
          </Pressable>
        ))}
      </View>
      <T variant="bodyStrong" style={{ textAlign: 'center', minHeight: 24 }}>
        {LABELS[stars]}
      </T>
      <Field
        label="Commentaire (facultatif)"
        value={comment}
        onChangeText={setComment}
        multiline
        maxLength={300}
        placeholder="Ponctualité, conduite, courtoisie…"
        style={{ minHeight: 96, paddingTop: space.md, textAlignVertical: 'top' }}
      />
      {send.error ? (
        <ErrorText>{send.error instanceof ApiError ? send.error.message : 'La note n’a pas été envoyée.'}</ErrorText>
      ) : null}
      <Button
        label="Envoyer la note"
        disabled={!stars}
        loading={send.isPending}
        onPress={() => send.mutate(undefined, { onSuccess: () => router.back() })}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  stars: { flexDirection: 'row', justifyContent: 'center', gap: space.sm, marginTop: space.md },
});
