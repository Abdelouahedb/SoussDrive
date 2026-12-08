import { Ionicons } from '@expo/vector-icons';
import type { AdminSpotDto } from '@soussdrive/shared';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { spotPhotoUri, spotPlace } from '@/components/spot-card';
import { Button, Card, EmptyState, ErrorText, Loading, Screen, T } from '@/components/ui';
import { useAdminSpots, useReorderSpots, useUpdateSpot } from '@/hooks/api-hooks';
import { ApiError } from '@/lib/api';
import { colors, radius, space } from '@/theme/tokens';

/** Lieux de Découvrir le Souss : ordre « Populaires », publication et accès à la fiche de chaque lieu. */
export default function AdminSpots() {
  const { data, isLoading, isError, error, refetch, isRefetching } = useAdminSpots();
  const update = useUpdateSpot();
  const reorder = useReorderSpots();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [listError, setListError] = useState<string | null>(null);

  if (isLoading) return <Loading />;
  if (isError || !data) {
    return (
      <Screen>
        <ErrorText>{(error as Error)?.message ?? 'Les lieux sont introuvables.'}</ErrorText>
      </Screen>
    );
  }

  const setPublished = async (spot: AdminSpotDto, published: boolean) => {
    setErrors((e) => ({ ...e, [spot.id]: '' }));
    try {
      await update.mutateAsync({ id: spot.id, body: { published } });
    } catch (e) {
      setErrors((current) => ({
        ...current,
        [spot.id]: e instanceof ApiError ? e.message : 'Le changement n’a pas été enregistré. Réessayez.',
      }));
    }
  };

  const move = async (index: number, delta: -1 | 1) => {
    const ids = data.map((s) => s.id);
    [ids[index], ids[index + delta]] = [ids[index + delta]!, ids[index]!];
    setListError(null);
    try {
      await reorder.mutateAsync(ids);
    } catch (e) {
      setListError(e instanceof ApiError ? e.message : 'L’ordre n’a pas été enregistré. Réessayez.');
    }
  };

  return (
    <Screen refreshing={isRefetching} onRefresh={refetch}>
      <T variant="h1">Lieux</T>
      <T variant="small" color={colors.stone}>
        Les lieux publiés apparaissent dans Découvrir, dans cet ordre.
      </T>
      <Button label="Ajouter un lieu" icon="add" onPress={() => router.push({ pathname: '/admin-spot/[id]', params: { id: 'new' } })} />
      {listError ? <ErrorText>{listError}</ErrorText> : null}
      {data.length === 0 ? (
        <EmptyState icon="images-outline" title="Aucun lieu" body="Ajoutez un premier lieu à faire découvrir aux clients." />
      ) : (
        data.map((spot, index) => (
          <Card key={spot.id}>
            <View style={styles.row}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Modifier ${spot.name}`}
                onPress={() => router.push({ pathname: '/admin-spot/[id]', params: { id: spot.id } })}
                style={styles.main}
              >
                <View style={styles.cover}>
                  {spot.photos[0] ? (
                    <Image source={{ uri: spotPhotoUri(spot.photos[0].url) }} style={StyleSheet.absoluteFill} contentFit="cover" />
                  ) : (
                    <Ionicons name="image-outline" size={24} color={colors.stoneLight} />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <T variant="bodyStrong" numberOfLines={2}>
                    {spot.name}
                  </T>
                  <T variant="small" color={colors.stone} numberOfLines={1}>
                    {spotPlace(spot) || spot.city}
                  </T>
                  <T variant="caption" color={colors.stone}>
                    {spot.photos.length === 0 ? 'Aucune photo' : spot.photos.length === 1 ? '1 photo' : `${spot.photos.length} photos`}
                  </T>
                </View>
              </Pressable>
              <View style={styles.arrows}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Monter ${spot.name}`}
                  disabled={index === 0 || reorder.isPending}
                  onPress={() => move(index, -1)}
                  hitSlop={8}
                  style={[styles.arrow, (index === 0 || reorder.isPending) && { opacity: 0.3 }]}
                >
                  <Ionicons name="chevron-up" size={22} color={colors.ink} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Descendre ${spot.name}`}
                  disabled={index === data.length - 1 || reorder.isPending}
                  onPress={() => move(index, 1)}
                  hitSlop={8}
                  style={[styles.arrow, (index === data.length - 1 || reorder.isPending) && { opacity: 0.3 }]}
                >
                  <Ionicons name="chevron-down" size={22} color={colors.ink} />
                </Pressable>
              </View>
            </View>
            <View style={[styles.row, { justifyContent: 'space-between' }]}>
              <T variant="small" color={spot.published ? colors.ink : colors.stone}>
                {spot.published ? 'Publié' : 'Non publié'}
              </T>
              <Switch
                value={spot.published}
                onValueChange={(v) => setPublished(spot, v)}
                disabled={update.isPending}
                trackColor={{ true: colors.argan, false: colors.line }}
                accessibilityLabel={`${spot.name} publié`}
              />
            </View>
            {errors[spot.id] ? <ErrorText>{errors[spot.id]}</ErrorText> : null}
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  cover: {
    width: 64,
    height: 64,
    borderRadius: radius.md,
    backgroundColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  arrows: { gap: space.xs },
  arrow: { width: 36, height: 36, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
});
