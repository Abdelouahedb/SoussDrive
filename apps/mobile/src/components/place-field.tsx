import { Ionicons } from '@expo/vector-icons';
import {
  isInSoussMassaBounds,
  OUT_OF_REGION_MESSAGE,
  searchPlaces,
  SOUSS_MASSA_BOUNDS,
  type PlaceResultDto,
  type PointInput,
} from '@soussdrive/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useCurrentLocation } from '@/hooks/use-location';
import { api } from '@/lib/api';
import { colors, fonts, radius, space } from '@/theme/tokens';
import { DEFAULT_CENTER, MapView } from './map/map-view';
import { Button, ErrorText, T, type IconName } from './ui';

type Mode = 'list' | 'map';

interface Row {
  key: string;
  label: string;
  detail: string | null;
  lat: number;
  lng: number;
}

const reverse = (lat: number, lng: number) =>
  api<PlaceResultDto>(`/geo/reverse?lat=${lat.toFixed(6)}&lng=${lng.toFixed(6)}`);

/**
 * Champ de lieu : liste des villes du Souss, recherche d'adresses (OpenStreetMap),
 * position actuelle ou point choisi directement sur la carte.
 * Avec `trigger`, l'écran dessine lui-même ce qui ouvre la recherche (une ligne de texte, par exemple).
 */
export function PlaceField({
  label,
  value,
  onChange,
  icon,
  exclude,
  error,
  trigger,
}: {
  label: string;
  value: PointInput | null;
  onChange: (p: PointInput) => void;
  icon: IconName;
  exclude?: string;
  error?: string;
  trigger?: (open: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('list');

  const close = () => {
    setOpen(false);
    setMode('list');
  };
  const choose = (p: PointInput) => {
    onChange(p);
    close();
  };

  return (
    <>
      {trigger ? (
        trigger(() => setOpen(true))
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label} : ${value?.label ?? 'non choisi'}`}
          onPress={() => setOpen(true)}
          style={[styles.field, error ? { borderColor: colors.pomegranate } : null]}
        >
          <Ionicons name={icon} size={20} color={colors.ink} />
          <View style={{ flex: 1 }}>
            <T variant="caption" color={colors.stone}>
              {label}
            </T>
            <T variant="bodyStrong" color={value ? colors.ink : colors.stoneLight} numberOfLines={2}>
              {value?.label ?? 'Choisir un lieu'}
            </T>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.stoneLight} />
        </Pressable>
      )}
      {error ? <ErrorText>{error}</ErrorText> : null}

      <Modal visible={open} animationType="slide" onRequestClose={close} statusBarTranslucent>
        {/* Une Modal s'ouvre dans une fenêtre native à part : sans son propre SafeAreaProvider,
            les marges de sécurité valent 0 et le titre passe sous la barre d'état (heure, batterie). */}
        <SafeAreaProvider>
          <SafeAreaView style={{ flex: 1, backgroundColor: colors.lime }} edges={['top', 'bottom']}>
          <View style={styles.modalHeader}>
            {mode === 'map' ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Retour à la liste" onPress={() => setMode('list')} hitSlop={12}>
                <Ionicons name="arrow-back" size={26} color={colors.ink} />
              </Pressable>
            ) : null}
            <T variant="h2" style={{ flex: 1 }}>
              {label}
            </T>
            <Pressable accessibilityRole="button" accessibilityLabel="Fermer" onPress={close} hitSlop={12}>
              <Ionicons name="close" size={28} color={colors.ink} />
            </Pressable>
          </View>
          {mode === 'list' ? (
            <PlaceList exclude={exclude} onChoose={choose} onMap={() => setMode('map')} />
          ) : (
            <MapPicker initial={value} onChoose={choose} />
          )}
          </SafeAreaView>
        </SafeAreaProvider>
      </Modal>
    </>
  );
}

function PlaceList({
  exclude,
  onChoose,
  onMap,
}: {
  exclude?: string;
  onChoose: (p: PointInput) => void;
  onMap: () => void;
}) {
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const loc = useCurrentLocation();
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 450);
    return () => clearTimeout(t);
  }, [query]);

  const remote = useQuery({
    queryKey: ['geo-search', debounced],
    queryFn: () => api<PlaceResultDto[]>(`/geo/search?q=${encodeURIComponent(debounced)}`),
    enabled: debounced.length >= 3,
    staleTime: 10 * 60_000,
  });

  const rows = useMemo<Row[]>(() => {
    const local: Row[] = searchPlaces(query)
      .filter((p) => p.name !== exclude)
      .map((p) => ({ key: p.id, label: p.name, detail: p.region, lat: p.lat, lng: p.lng }));
    const seen = new Set(local.map((r) => r.label));
    const found: Row[] = (debounced.length >= 3 ? (remote.data ?? []) : [])
      .filter((p) => !seen.has(p.label))
      .map((p, i) => ({ key: `r${i}`, label: p.label, detail: p.detail, lat: p.lat, lng: p.lng }));
    return [...local, ...found];
  }, [query, debounced, exclude, remote.data]);

  const [outside, setOutside] = useState(false);
  const useMyPosition = async () => {
    setLocating(true);
    setOutside(false);
    const c = await loc.locate();
    if (c) {
      try {
        const place = await reverse(c.lat, c.lng);
        if (place.inRegion) onChoose({ label: place.label, lat: c.lat, lng: c.lng });
        else setOutside(true);
      } catch {
        if (isInSoussMassaBounds(c)) onChoose({ label: 'Ma position', lat: c.lat, lng: c.lng });
        else setOutside(true);
      }
    }
    setLocating(false);
  };

  return (
    <>
      <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
        <TextInput
          autoFocus
          value={query}
          onChangeText={setQuery}
          placeholder="Ville, quartier, adresse…"
          placeholderTextColor={colors.stoneLight}
          accessibilityLabel="Rechercher un lieu"
          style={styles.search}
        />
        <View style={styles.shortcuts}>
          <Button label="Ma position" icon="locate" kind="ghost" style={{ flex: 1, paddingHorizontal: space.sm }} onPress={useMyPosition} loading={locating} />
          <Button label="Sur la carte" icon="map" kind="ghost" style={{ flex: 1 }} onPress={onMap} />
        </View>
        {loc.error ? <ErrorText>{loc.error}</ErrorText> : null}
        {outside ? <ErrorText>Votre position est hors de la région Souss-Massa. {OUT_OF_REGION_MESSAGE}</ErrorText> : null}
      </View>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: space.lg, gap: space.xs }}
        ListFooterComponent={
          remote.isFetching ? <ActivityIndicator color={colors.ink} style={{ marginTop: space.md }} /> : undefined
        }
        ListEmptyComponent={
          !remote.isFetching ? (
            <T variant="small" color={colors.stone}>
              Aucun lieu ne correspond. Essayez une autre orthographe ou choisissez le point sur la carte.
            </T>
          ) : undefined
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => onChoose({ label: item.label, lat: item.lat, lng: item.lng })}
            style={({ pressed }) => [styles.placeRow, pressed && { backgroundColor: colors.line }]}
          >
            <Ionicons name="location-outline" size={20} color={colors.stone} />
            <View style={{ flex: 1 }}>
              <T variant="bodyStrong" numberOfLines={2}>
                {item.label}
              </T>
              {item.detail && !item.label.includes(item.detail) ? (
                <T variant="small" color={colors.stone} numberOfLines={1}>
                  {item.detail}
                </T>
              ) : null}
            </View>
          </Pressable>
        )}
      />
    </>
  );
}

/** Choix d'un point précis : on touche la carte, l'adresse s'affiche, on confirme. */
function MapPicker({ initial, onChoose }: { initial: PointInput | null; onChoose: (p: PointInput) => void }) {
  const [center, setCenter] = useState(initial ? { lat: initial.lat, lng: initial.lng } : DEFAULT_CENTER);
  const [pin, setPin] = useState<PointInput | null>(initial);
  const [area, setArea] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  /** Le point touché est hors de la région : on l'affiche, mais on ne peut pas le choisir. */
  const [outside, setOutside] = useState(false);
  const loc = useCurrentLocation();

  const pick = async (lat: number, lng: number) => {
    setPin({ label: 'Recherche de l’adresse…', lat, lng });
    setArea(null);
    setOutside(false);
    setResolving(true);
    try {
      const place = await reverse(lat, lng);
      setPin({ label: place.label, lat, lng });
      setArea(place.detail);
      setOutside(!place.inRegion);
    } catch {
      setPin({ label: `Point ${lat.toFixed(5)}, ${lng.toFixed(5)}`, lat, lng });
      setOutside(!isInSoussMassaBounds({ lat, lng }));
    } finally {
      setResolving(false);
    }
  };

  const goToMe = async () => {
    const c = await loc.locate();
    if (c) {
      // La carte ne sort pas de la région : hors du Souss, on n'y recentre pas.
      if (isInSoussMassaBounds(c)) setCenter(c);
      await pick(c.lat, c.lng);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <MapView
        height="100%"
        style={{ flex: 1, borderRadius: 0 }}
        center={center}
        zoom={14}
        markers={pin ? [{ id: 'pick', lat: pin.lat, lng: pin.lng, kind: 'pick' }] : []}
        onPick={pick}
        maxBounds={SOUSS_MASSA_BOUNDS}
      />
      <View style={styles.pickPanel}>
        <T variant="caption" color={colors.stone}>
          {pin ? 'Point choisi' : 'Touchez la carte pour placer le point de rendez-vous'}
        </T>
        {pin ? (
          <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
            <Ionicons name="location" size={20} color={colors.ink} style={{ marginTop: 2 }} />
            <View style={{ flex: 1, gap: 2 }}>
              <T variant="h3" numberOfLines={3}>
                {pin.label}
              </T>
              {area && !resolving && !pin.label.includes(area) ? (
                <T variant="small" color={colors.stone}>
                  {area}
                </T>
              ) : null}
              {!resolving ? (
                <T variant="caption" color={colors.stoneLight}>
                  {pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}
                </T>
              ) : null}
            </View>
          </View>
        ) : null}
        {outside && !resolving ? <ErrorText>{OUT_OF_REGION_MESSAGE}</ErrorText> : null}
        {loc.error ? <ErrorText>{loc.error}</ErrorText> : null}
        <View style={styles.shortcuts}>
          <Button label="Ma position" icon="locate" kind="ghost" style={{ flex: 1, paddingHorizontal: space.sm }} onPress={goToMe} loading={loc.loading} />
          <Button
            label="Choisir ce point"
            style={{ flex: 1.3 }}
            disabled={!pin || resolving || outside}
            onPress={() => pin && !outside && onChoose(pin)}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.line,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  modalHeader: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  search: {
    minHeight: 52,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.ink,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
  },
  shortcuts: { flexDirection: 'row', gap: space.sm },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md },
  pickPanel: {
    backgroundColor: colors.surface,
    padding: space.lg,
    gap: space.sm,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    marginTop: -radius.lg,
  },
});
