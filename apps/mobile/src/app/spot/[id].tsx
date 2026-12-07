import { Ionicons } from '@expo/vector-icons';
import { DEFAULT_ORIGIN, tripTypeLabel, type SpotDetailDto, type TripType } from '@soussdrive/shared';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Price } from '@/components/ride';
import { spotPhotoUri, spotPlace } from '@/components/spot-card';
import { Button, ErrorText, Loading, Segmented, T, type IconName } from '@/components/ui';
import { useSpot } from '@/hooks/api-hooks';
import { formatDuration, formatKm } from '@/lib/format';
import { colors, radius, space } from '@/theme/tokens';

/** Paramètres envoyés par le fil Découvrir : l'origine des distances de la carte, et son libellé. */
type Params = {
  id: string;
  lat?: string;
  lng?: string;
  /** Libellé du départ affiché dans le fil (« Talborjt, Agadir »). */
  from?: string;
  /** « 1 » : le départ est la position de l'appareil (« de vous »). */
  here?: string;
};

const HERO_HEIGHT = 320;

function originFromParams(lat?: string, lng?: string): { lat: number; lng: number } | null {
  const la = Number(lat);
  const ln = Number(lng);
  return lat && lng && Number.isFinite(la) && Number.isFinite(ln) ? { lat: la, lng: ln } : null;
}

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/client/discover');
}

/** Page d'un lieu : photos, distance, affluence, description, puis aller simple ou aller-retour et « Y aller ». */
export default function SpotPage() {
  const params = useLocalSearchParams<Params>();
  const insets = useSafeAreaInsets();
  const { data, isLoading, isError, error, refetch, isFetching } = useSpot(
    params.id,
    originFromParams(params.lat, params.lng),
  );

  if (isLoading || isError || !data) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + space.sm }]}>
        <StatusBar style="dark" />
        <View style={{ paddingHorizontal: space.lg }}>
          <BackCircle />
        </View>
        {isLoading ? (
          <Loading />
        ) : (
          <View style={{ padding: space.lg, gap: space.md }}>
            <ErrorText>{(error as Error | null)?.message ?? 'Ce lieu est introuvable.'}</ErrorText>
            <Button label="Réessayer" kind="ghost" onPress={() => void refetch()} loading={isFetching} />
          </View>
        )}
      </View>
    );
  }

  const here = params.here === '1' && !data.origin.isDefault;
  const originLabel = data.origin.isDefault ? DEFAULT_ORIGIN.label : params.from || 'Ma position';
  return <SpotDetail spot={data} originLabel={originLabel} here={here} />;
}

function SpotDetail({ spot, originLabel, here }: { spot: SpotDetailDto; originLabel: string; here: boolean }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [trip, setTrip] = useState<TripType>('ROUND_TRIP');
  const [index, setIndex] = useState(0);
  /** Largeur réelle de la galerie (sur le web, la barre de défilement peut en prendre une partie). */
  const [pageWidth, setPageWidth] = useState(width);
  /** La photo est passée sous la barre d'état : son texte redevient foncé. */
  const [scrolled, setScrolled] = useState(false);

  const photos = spot.photos;
  const place = spotPlace(spot);
  const shown = Math.min(index, Math.max(photos.length - 1, 0));
  const credit = photos[shown]?.credit;
  const roundTrip = trip === 'ROUND_TRIP';

  const km = formatKm(spot.distanceKm);
  const distance = `${spot.distanceSource === 'estimate' ? `Environ ${km}` : km} ${
    here ? 'de vous' : `depuis ${originLabel}`
  }, environ ${formatDuration(spot.durationMin)} de route`;

  const go = () => {
    // Le nom suffit quand la ville porte le même (Taghazout, Imsouane…).
    const destLabel = spot.city === spot.name ? spot.name : `${spot.name}, ${spot.city}`;
    // Retour aux onglets du client déjà ouverts (et non une deuxième série d'onglets par-dessus),
    // sur l'onglet Demander, dont le formulaire repart de ces paramètres grâce au nouveau `nonce`.
    router.dismissTo({
      pathname: '/client',
      params: {
        // L'origine renvoyée par l'API : l'écran Demander calcule alors le même prix minimum.
        originLabel,
        originLat: String(spot.origin.lat),
        originLng: String(spot.origin.lng),
        destLabel,
        destLat: String(spot.lat),
        destLng: String(spot.lng),
        trip,
        nonce: String(Date.now()),
      },
    });
  };

  return (
    <View style={styles.screen}>
      <StatusBar style={scrolled ? 'dark' : 'light'} />
      <ScrollView
        style={{ flex: 1 }}
        scrollEventThrottle={32}
        onScroll={(e) => setScrolled(e.nativeEvent.contentOffset.y > HERO_HEIGHT - insets.top - radius.lg)}
      >
        <View
          style={{ height: HERO_HEIGHT, backgroundColor: colors.line }}
          onLayout={(e) => setPageWidth(e.nativeEvent.layout.width)}
        >
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            scrollEventThrottle={32}
            onScroll={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / pageWidth))}
          >
            {photos.map((p, i) => (
              <Image
                key={p.url}
                source={{ uri: spotPhotoUri(p.url) }}
                style={{ width: pageWidth, height: HERO_HEIGHT, backgroundColor: colors.line }}
                contentFit="cover"
                transition={200}
                accessibilityLabel={`${spot.name}, photo ${i + 1} sur ${photos.length}`}
              />
            ))}
          </ScrollView>
          <View style={[styles.heroShade, { height: insets.top + 66 }]} />
          {photos.length > 1 ? (
            <View style={styles.count}>
              <Ionicons name="images-outline" size={14} color={colors.white} />
              <T variant="caption" color={colors.white} style={{ fontSize: 13 }}>
                {shown + 1} / {photos.length}
              </T>
            </View>
          ) : null}
        </View>

        <View style={styles.sheet}>
          <T variant="h1">{spot.name}</T>
          {place ? (
            <T variant="body" color={colors.stone}>
              {place}
            </T>
          ) : null}
          <View style={styles.facts}>
            <Fact icon="car-outline">{distance}</Fact>
            <Fact icon="people-outline">{spot.crowdNote}</Fact>
          </View>
          <T variant="body" color={colors.inkSoft} style={styles.about}>
            {spot.description}
          </T>
          {credit ? (
            <T variant="small" color={colors.stone} style={styles.credit}>
              {credit}
            </T>
          ) : null}
        </View>
      </ScrollView>

      <View style={[styles.back, { top: insets.top + 10 }]}>
        <BackCircle />
      </View>

      <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, space.lg) }]}>
        <Segmented
          label="Type de trajet"
          hideLabel
          value={trip}
          onChange={setTrip}
          options={[
            { value: 'ONE_WAY', label: tripTypeLabel.ONE_WAY },
            { value: 'ROUND_TRIP', label: tripTypeLabel.ROUND_TRIP },
          ]}
        />
        <View style={styles.book}>
          <View>
            <Price value={roundTrip ? spot.roundTripMinMad : spot.oneWayMinMad} />
            <T variant="small" color={colors.stone} style={styles.fine}>
              {roundTrip ? 'minimum, aller et retour' : 'minimum, aller simple'}
            </T>
          </View>
          <Button label="Y aller" onPress={go} style={{ flex: 1 }} />
        </View>
      </View>
    </View>
  );
}

function Fact({ icon, children }: { icon: IconName; children: string }) {
  return (
    <View style={styles.fact}>
      <Ionicons name={icon} size={20} color={colors.stone} style={styles.factIcon} />
      <T variant="body" style={styles.factText}>
        {children}
      </T>
    </View>
  );
}

function BackCircle() {
  return (
    <Pressable
      onPress={goBack}
      accessibilityRole="button"
      accessibilityLabel="Retour"
      hitSlop={8}
      style={({ pressed }) => [styles.backCircle, pressed && { opacity: 0.8 }]}
    >
      <Ionicons name="chevron-back" size={22} color={colors.ink} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.lime },
  // Dégradé indigo (colors.ink) en haut de la photo : la barre d'état et le bouton retour restent lisibles.
  heroShade: {
    position: 'absolute',
    pointerEvents: 'none',
    top: 0,
    left: 0,
    right: 0,
    backgroundImage: 'linear-gradient(to bottom, rgba(20, 33, 61, 0.55), rgba(20, 33, 61, 0))',
  },
  count: {
    position: 'absolute',
    pointerEvents: 'none',
    right: space.lg,
    bottom: radius.lg + space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(20, 33, 61, 0.72)',
  },
  sheet: {
    marginTop: -radius.lg,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    backgroundColor: colors.lime,
    paddingTop: 20,
    paddingHorizontal: space.lg,
    paddingBottom: space.xl,
  },
  facts: { marginTop: space.lg, marginBottom: 14, gap: 10 },
  fact: { flexDirection: 'row', gap: space.md },
  factIcon: { width: 22, paddingTop: 1 },
  factText: { flex: 1, fontSize: 15, lineHeight: 21 },
  about: { fontSize: 15, lineHeight: 22 },
  credit: { marginTop: space.lg, fontSize: 12, lineHeight: 16 },
  back: { position: 'absolute', left: space.lg },
  backCircle: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bar: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: space.lg,
    paddingHorizontal: space.lg,
    gap: 14,
  },
  book: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  fine: { fontSize: 12, lineHeight: 16, marginTop: 2 },
});
