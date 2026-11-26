import * as Haptics from 'expo-haptics';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { PanResponder, Platform, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { colors, radius, space } from '@/theme/tokens';
import { Stepper } from './pickers';
import { T } from './ui';

/** Les trois zones du curseur, du prix minimum au double du minimum. */
const ZONES = [
  { color: '#F4A6A0', text: '#B3261E', label: 'Proche du minimum : peu de conducteurs accepteront' },
  { color: '#F5A045', text: '#9A4F00', label: 'Prix correct' },
  { color: '#4CA174', text: colors.argan, label: 'Prix attractif : les conducteurs répondront plus vite' },
] as const;

const THUMB = 28;

interface Live {
  width: number;
  value: number;
  min: number;
  max: number;
  start: number;
  onChange: (v: number) => void;
}

/** Gestes du curseur : toucher la barre place le prix, glisser le fait varier d'1 MAD à la fois. */
function createSliderPan(live: RefObject<Live>) {
  const set = (v: number) => {
    const { min: lo, max: hi, value: cur, onChange: cb } = live.current;
    const next = Math.round(Math.min(hi, Math.max(lo, v)));
    if (next !== cur) {
      live.current.value = next;
      cb(next);
      if (Platform.OS !== 'web') void Haptics.selectionAsync();
    }
  };
  const fromX = (x: number) => {
    const { width: w, min: lo, max: hi } = live.current;
    if (w) set(lo + (Math.min(w, Math.max(0, x)) / w) * (hi - lo));
  };
  return PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > Math.abs(g.dy),
    // Le défilement de la page ne doit pas voler le geste pendant qu'on fait glisser.
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      fromX(e.nativeEvent.locationX - THUMB / 2);
      live.current.start = live.current.value;
    },
    onPanResponderMove: (_, g) => {
      const { width: w, min: lo, max: hi, start } = live.current;
      if (w) set(start + (g.dx / w) * (hi - lo));
    },
  });
}

function zoneOf(ratio: number) {
  return ZONES[ratio < 1 / 3 ? 0 : ratio < 2 / 3 ? 1 : 2]!;
}

/**
 * Curseur de prix en dirhams entiers : on le fait glisser ou on touche la barre,
 * et les boutons − / + ajustent d'1 MAD. La barre va du prix minimum (carburant) au double ;
 * au-delà, les boutons + permettent encore de monter (jusqu'à `ceiling`).
 */
export function PriceSlider({
  value,
  min,
  onChange,
  ceiling = min * 5,
}: {
  value: number;
  min: number;
  onChange: (v: number) => void;
  ceiling?: number;
}) {
  const max = Math.max(min * 2, min + 20);
  const [width, setWidth] = useState(0);
  // Valeurs lues dans les gestes : un ref évite de recréer le PanResponder à chaque rendu.
  const live = useRef<Live>({ width: 0, value, min, max, start: value, onChange });
  useLayoutEffect(() => {
    live.current = { ...live.current, width, value, min, max, onChange };
  });

  // Gestionnaire de gestes créé une seule fois : il ne lit `live` que pendant les gestes, jamais
  // au rendu. Le recréer à chaque rendu casserait le glissement en cours (PanResponder garde son état).
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() => createSliderPan(live));

  const ratio = Math.min(1, Math.max(0, (value - min) / (max - min)));
  const zone = zoneOf(ratio);

  return (
    <View style={{ gap: space.sm, userSelect: 'none' }}>
      <View style={styles.row}>
        <T variant="smallStrong" color={zone.text} style={{ flex: 1 }}>
          {zone.label}
        </T>
        <Stepper label="le prix" value={value} onChange={onChange} min={min} max={ceiling} step={1} hideValue />
      </View>

      <View
        style={styles.touch}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width - THUMB)}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Prix proposé"
        accessibilityValue={{ min, max, now: value, text: `${value} dirhams` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => onChange(e.nativeEvent.actionName === 'increment' ? value + 1 : Math.max(min, value - 1))}
        {...pan.panHandlers}
      >
        <View style={[styles.track, { marginHorizontal: THUMB / 2 }]} pointerEvents="none">
          {ZONES.map((z, i) => (
            <View
              key={z.color}
              style={[
                styles.segment,
                { backgroundColor: z.color, opacity: zoneOf(ratio) === z ? 1 : 0.55 },
                i === 0 && styles.first,
                i === ZONES.length - 1 && styles.last,
              ]}
            />
          ))}
        </View>
        <View pointerEvents="none" style={[styles.thumb, { left: ratio * width, borderColor: zone.color }]} />
      </View>

      <View style={styles.row}>
        <T variant="caption" color={colors.stone}>
          {min} MAD (minimum)
        </T>
        <T variant="caption" color={colors.stone}>
          {max} MAD{value > max ? ` (vous proposez ${value})` : ''}
        </T>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  // Pas de sélection de texte pendant le glissement (web).
  touch: { height: 44, justifyContent: 'center', userSelect: 'none' },
  track: { height: 10, flexDirection: 'row', gap: 3 },
  segment: { flex: 1, height: '100%' },
  first: { borderTopLeftRadius: radius.pill, borderBottomLeftRadius: radius.pill },
  last: { borderTopRightRadius: radius.pill, borderBottomRightRadius: radius.pill },
  thumb: {
    position: 'absolute',
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    backgroundColor: colors.white,
    borderWidth: 4,
    shadowColor: colors.ink,
    shadowOpacity: 0.25,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
});
