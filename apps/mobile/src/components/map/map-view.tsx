import type { StyleProp, ViewStyle } from 'react-native';
import { View } from 'react-native';
import { colors, radius } from '@/theme/tokens';
import LeafletMap, { type MapMarker } from './leaflet-map';

export type { MapMarker };

/** Agadir : centre par défaut de la carte. */
export const DEFAULT_CENTER = { lat: 30.4278, lng: -9.5981 };

/** Carte encadrée, utilisable dans n'importe quel écran natif. */
export function MapView({
  height = 220,
  style,
  center = DEFAULT_CENTER,
  zoom,
  markers,
  route,
  fit,
  onPick,
  maxBounds,
}: {
  height?: number | '100%';
  style?: StyleProp<ViewStyle>;
  center?: { lat: number; lng: number };
  zoom?: number;
  markers?: MapMarker[];
  route?: [number, number][];
  fit?: boolean;
  onPick?: (lat: number, lng: number) => Promise<void>;
  maxBounds?: { south: number; north: number; west: number; east: number };
}) {
  return (
    <View
      style={[
        { height, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.line },
        style,
      ]}
      accessibilityLabel="Carte"
    >
      <LeafletMap
        center={center}
        zoom={zoom}
        markers={markers}
        route={route}
        fit={fit}
        pickable={!!onPick}
        onPick={onPick}
        maxBounds={maxBounds}
        dom={{ style: { flex: 1 }, scrollEnabled: false }}
      />
    </View>
  );
}
