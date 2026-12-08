import type { SpotCardDto } from '@soussdrive/shared';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';
import { API_URL } from '@/lib/config';
import { formatDuration, formatKm } from '@/lib/format';
import { colors, radius, space } from '@/theme/tokens';
import { Price } from './ride';
import { T } from './ui';

/** Les photos des lieux sont publiques : l'API renvoie un chemin, sans jeton à joindre. */
export const spotPhotoUri = (path: string) => `${API_URL}${path}`;

/**
 * « Taghazout, Agadir Ida-Outanane » : la ville puis la province, sans redire le nom du lieu
 * (Taghazout, Tafraout…) ni la province quand c'est aussi la ville (Tiznit, Taroudant).
 */
export function spotPlace(s: Pick<SpotCardDto, 'name' | 'city' | 'province'>): string {
  return [s.city, s.province].filter((part, i, all) => part !== s.name && all.indexOf(part) === i).join(', ');
}

/** « 37 km, 50 min de route » ; « Environ 37 km… » quand la distance est estimée (service d'itinéraire muet). */
export function spotTripText(s: Pick<SpotCardDto, 'distanceKm' | 'durationMin' | 'distanceSource'>): string {
  const km = formatKm(s.distanceKm);
  return `${s.distanceSource === 'estimate' ? `Environ ${km}` : km}, ${formatDuration(s.durationMin)} de route`;
}

/** Un lieu du fil Découvrir : grande photo avec le nom dessus, distance et prix minimum dessous. */
export function SpotCard({ spot, onPress }: { spot: SpotCardDto; onPress: () => void }) {
  const place = spotPlace(spot);
  const trip = spotTripText(spot);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${spot.name}${place ? `, ${place}` : ''}. ${trip}. Dès ${spot.oneWayMinMad} dirhams`}
      style={({ pressed }) => pressed && { opacity: 0.9 }}
    >
      <View style={styles.shot}>
        {spot.coverUrl ? (
          <Image
            source={{ uri: spotPhotoUri(spot.coverUrl) }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={200}
            recyclingKey={spot.id}
          />
        ) : null}
        <View style={styles.shade} />
        <View style={styles.name}>
          <T variant="h1" color={colors.white} numberOfLines={2} style={styles.title}>
            {spot.name}
          </T>
          {place ? (
            <T variant="small" color={colors.white} numberOfLines={1} style={styles.place}>
              {place}
            </T>
          ) : null}
        </View>
      </View>
      <View style={styles.trip}>
        <T variant="small" color={colors.stone} numberOfLines={1} style={{ flexShrink: 1 }}>
          {trip}
        </T>
        <View style={styles.price}>
          <T variant="small" color={colors.stone}>
            dès
          </T>
          <Price value={spot.oneWayMinMad} size="sm" />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  shot: { height: 252, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.line },
  // Dégradé indigo (colors.ink) sur le bas de la photo, pour lire le nom en blanc.
  shade: {
    position: 'absolute',
    pointerEvents: 'none',
    top: '45%',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundImage: 'linear-gradient(to bottom, rgba(20, 33, 61, 0), rgba(20, 33, 61, 0.82))',
  },
  name: { position: 'absolute', left: space.lg, right: space.lg, bottom: 14 },
  title: { lineHeight: 32, letterSpacing: -0.4 },
  place: { opacity: 0.88, marginTop: 2 },
  trip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: space.md,
    paddingTop: 10,
    paddingHorizontal: space.xs,
  },
  price: { flexDirection: 'row', alignItems: 'baseline', gap: space.xs },
});
