import { Ionicons } from '@expo/vector-icons';
import type { RideRequestDto } from '@soussdrive/shared';
import { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRoute } from '@/hooks/api-hooks';
import { useCurrentLocation } from '@/hooks/use-location';
import { formatAway, formatDuration, formatKm, formatTime } from '@/lib/format';
import { colors, radius, space } from '@/theme/tokens';
import { MapView, type MapMarker } from './map/map-view';
import { T } from './ui';

/**
 * Carte d'une course : itinéraire réel du départ à la destination, et selon le moment
 * - conducteur qui consulte une demande : sa position et sa distance jusqu'au client ;
 * - pendant la course : la position en direct du conducteur et le temps restant.
 */
export function RideMap({ r, viewerId }: { r: RideRequestDto; viewerId?: string }) {
  const isClient = r.client.id === viewerId;
  const isAssignedDriver = r.driver?.id === viewerId;
  const live = r.driverLocation;
  // Un conducteur qui consulte une demande ouverte voit sa propre distance jusqu'au client.
  const showMyDistance = !isClient && r.status === 'OPEN';
  const me = useCurrentLocation();
  const { locate } = me;
  useEffect(() => {
    if (showMyDistance) void locate();
  }, [showMyDistance, locate]);

  const trip = useRoute(r.origin, r.destination);
  const approach = useRoute(showMyDistance ? me.coords : null, r.origin);

  const markers = useMemo<MapMarker[]>(() => {
    const list: MapMarker[] = [
      { id: 'o', lat: r.origin.lat, lng: r.origin.lng, kind: 'origin', label: r.origin.label },
      { id: 'd', lat: r.destination.lat, lng: r.destination.lng, kind: 'destination', label: r.destination.label },
    ];
    if (live) list.push({ id: 'drv', lat: live.lat, lng: live.lng, kind: 'driver', label: r.driver?.fullName });
    if (showMyDistance && me.coords) list.push({ id: 'me', lat: me.coords.lat, lng: me.coords.lng, kind: 'me', label: 'Vous' });
    return list;
  }, [r.origin, r.destination, r.driver?.fullName, live, showMyDistance, me.coords]);

  const route = useMemo<[number, number][]>(
    () => [...(approach.data?.coordinates ?? []), ...(trip.data?.coordinates ?? [])],
    [approach.data, trip.data],
  );

  let headline: string | null = null;
  let sub: string | null = null;
  if (live && (isClient || isAssignedDriver)) {
    const away = formatAway(live.distanceKm, live.etaMin, live.target === 'pickup' && isClient ? 'de vous' : 'du client');
    if (live.target === 'pickup') {
      headline = isClient ? `${r.driver?.fullName.split(' ')[0]} : ${away?.replace(/^À/, 'à')}` : away;
    } else {
      headline = `Arrivée à ${r.destination.label} ${live.etaMin !== null ? `dans environ ${formatDuration(live.etaMin)}` : 'bientôt'}`;
      sub = live.distanceKm !== null ? `Encore ${formatKm(live.distanceKm)}` : null;
    }
    sub = [sub, `Position mise à jour à ${formatTime(live.at)}`].filter(Boolean).join('. ');
  } else if (showMyDistance && approach.data) {
    headline = formatAway(approach.data.distanceKm, approach.data.durationMin, 'du client');
    sub = 'Distance par la route depuis votre position actuelle.';
  } else if ((r.status === 'MATCHED' || r.status === 'IN_PROGRESS') && (isClient || isAssignedDriver)) {
    sub = isClient
      ? 'La position du conducteur apparaîtra ici dès qu’il partagera sa localisation.'
      : 'Votre position est partagée avec le client tant que l’app est ouverte.';
  }

  return (
    <View style={{ gap: space.sm }}>
      <MapView height={240} markers={markers} route={route} fit center={r.origin} />
      {headline || sub ? (
        <View style={styles.info}>
          <Ionicons name={live ? 'car' : 'navigate'} size={18} color={colors.ink} />
          <View style={{ flex: 1, gap: 2 }}>
            {headline ? <T variant="bodyStrong">{headline}</T> : null}
            {sub ? (
              <T variant="small" color={colors.stone}>
                {sub}
              </T>
            ) : null}
          </View>
        </View>
      ) : null}
      {trip.data ? (
        <T variant="caption" color={colors.stone}>
          Trajet : {formatKm(trip.data.distanceKm)}
          {trip.data.durationMin !== null ? `, environ ${formatDuration(trip.data.durationMin)} de route` : ''}
          {trip.data.source === 'estimate' ? ' (estimation)' : ''}
        </T>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  info: {
    flexDirection: 'row',
    gap: space.sm,
    alignItems: 'flex-start',
    backgroundColor: colors.saffronSoft,
    borderRadius: radius.md,
    padding: space.md,
  },
});
