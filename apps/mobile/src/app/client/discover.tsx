import { Ionicons } from '@expo/vector-icons';
import { DEFAULT_ORIGIN, isInSoussMassaBounds, type PlaceResultDto, type PointInput } from '@soussdrive/shared';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { PlaceField } from '@/components/place-field';
import { SpotCard } from '@/components/spot-card';
import { Button, EmptyState, ErrorText, Loading, Screen, Segmented, T } from '@/components/ui';
import { useSpots } from '@/hooks/api-hooks';
import { useCurrentLocation } from '@/hooks/use-location';
import { api } from '@/lib/api';
import { colors, space } from '@/theme/tokens';

type Sort = 'popular' | 'near';

/** Sans réponse à la demande de position (fenêtre du navigateur ignorée), on part du centre d'Agadir. */
const LOCATE_WAIT_MS = 10_000;

/** Libellé de départ quand l'adresse de la position n'est pas (encore) connue, comme dans PlaceField. */
const MY_POSITION = 'Ma position';

/** « Talborjt, Agadir » (quartier, ville) ; sinon l'adresse. Sans OpenStreetMap, l'API met des coordonnées dans `detail`. */
function placeName(p: PlaceResultDto): string {
  return p.detail && p.detail !== `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}` ? p.detail : p.label;
}

/**
 * Découvrir le Souss : les lieux en photos, avec la distance et le prix minimum depuis la position
 * du client (ou le centre d'Agadir), et un autre point de départ au choix.
 */
export default function Discover() {
  const [sort, setSort] = useState<Sort>('popular');
  /** Point de départ choisi à la main ; il passe avant la position de l'appareil. */
  const [picked, setPicked] = useState<PointInput | null>(null);
  const loc = useCurrentLocation();
  const { locate } = loc;

  // Position demandée à l'ouverture de l'onglet (la permission n'est demandée qu'ici).
  useEffect(() => {
    void locate();
  }, [locate]);

  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setWaited(true), LOCATE_WAIT_MS);
    return () => clearTimeout(t);
  }, []);

  // Position trouvée, refusée ou introuvable : on peut charger les lieux.
  const settled = picked !== null || loc.coords !== null || loc.error !== null || waited;
  const from = picked ?? loc.coords;
  const list = useSpots({ lat: from?.lat, lng: from?.lng, sort }, settled);

  // Même règle que l'API (hors du rectangle de la région : centre d'Agadir) tant que la réponse
  // affichée est celle d'une requête précédente (changement de tri ou de départ).
  const isDefault =
    list.data && !list.isPlaceholderData ? list.data.origin.isDefault : !from || !isInSoussMassaBounds(from);
  const here = !picked && !isDefault;

  const origin = list.data?.origin;
  const address = useQuery({
    queryKey: ['geo-reverse', origin?.lat, origin?.lng],
    queryFn: () => api<PlaceResultDto>(`/geo/reverse?lat=${origin!.lat}&lng=${origin!.lng}`),
    enabled: here && !!origin && !origin.isDefault,
    staleTime: 30 * 60_000,
  });

  const originLabel = isDefault
    ? DEFAULT_ORIGIN.label
    : picked
      ? picked.label
      : address.data
        ? placeName(address.data)
        : MY_POSITION;
  const fromLine = !settled
    ? 'Recherche de votre position…'
    : `Depuis ${originLabel === MY_POSITION ? 'votre position' : originLabel}`;

  const open = (id: string) => {
    const o = list.data?.origin;
    router.push({
      pathname: '/spot/[id]',
      params: {
        id,
        // Le point arrondi renvoyé par l'API : la page du lieu affiche alors le même prix que la carte.
        ...(o && !o.isDefault ? { lat: String(o.lat), lng: String(o.lng) } : null),
        from: originLabel,
        ...(here ? { here: '1' } : null),
      },
    });
  };

  return (
    <Screen
      refreshing={list.isRefetching}
      onRefresh={() => {
        // Position refusée puis autorisée dans les réglages : on la redemande.
        if (!picked && !loc.coords) void locate();
        void list.refetch();
      }}
    >
      <View style={{ gap: space.xs }}>
        <T variant="h1">Découvrir le Souss</T>
        <PlaceField
          label="Départ"
          icon="navigate"
          value={picked}
          onChange={setPicked}
          trigger={(openSearch) => (
            <Pressable
              onPress={openSearch}
              accessibilityRole="button"
              accessibilityLabel={fromLine}
              accessibilityHint="Choisir un autre point de départ"
              hitSlop={8}
              style={({ pressed }) => [styles.from, pressed && { opacity: 0.6 }]}
            >
              <Ionicons name="navigate" size={14} color={colors.ink} />
              <T variant="small" color={colors.stone} numberOfLines={1} style={{ flexShrink: 1 }}>
                {fromLine}
              </T>
            </Pressable>
          )}
        />
      </View>

      <Segmented
        label="Trier les lieux"
        hideLabel
        value={sort}
        onChange={setSort}
        options={[
          { value: 'popular', label: 'Populaires' },
          { value: 'near', label: 'Près de moi' },
        ]}
      />

      {!settled || list.isLoading ? <Loading /> : null}
      {list.isError ? (
        <View style={{ gap: space.md }}>
          <ErrorText>Les lieux n’ont pas pu être chargés.</ErrorText>
          <Button label="Réessayer" kind="ghost" onPress={() => void list.refetch()} loading={list.isFetching} />
        </View>
      ) : null}
      {/* Après un échec sur un autre tri ou un autre départ, les anciens lieux ne correspondent plus à l'en-tête. */}
      {list.data && !(list.isError && list.isPlaceholderData) ? (
        list.data.spots.length === 0 ? (
          <EmptyState
            icon="compass-outline"
            title="Aucun lieu à découvrir pour le moment"
            body="Les lieux ajoutés par SoussDrive apparaîtront ici. Tirez vers le bas pour actualiser."
          />
        ) : (
          <View style={{ gap: space.xl }}>
            {list.data.spots.map((s) => (
              <SpotCard key={s.id} spot={s} onPress={() => open(s.id)} />
            ))}
          </View>
        )
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  from: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', maxWidth: '100%' },
});
