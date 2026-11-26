import { Ionicons } from '@expo/vector-icons';
import { searchPlaces, type PointInput } from '@soussdrive/shared';
import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatDeparture } from '@/lib/format';
import { colors, fonts, radius, space } from '@/theme/tokens';
import { T, type IconName } from './ui';

/** Champ de lieu : ouvre une liste des villes du Souss, filtrable au clavier. */
export function PlaceField({
  label,
  value,
  onChange,
  icon,
  exclude,
  error,
}: {
  label: string;
  value: PointInput | null;
  onChange: (p: PointInput) => void;
  icon: IconName;
  exclude?: string;
  error?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const results = useMemo(() => searchPlaces(query).filter((p) => p.name !== exclude), [query, exclude]);

  return (
    <>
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
          <T variant="bodyStrong" color={value ? colors.ink : colors.stoneLight} numberOfLines={1}>
            {value?.label ?? 'Choisir un lieu'}
          </T>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.stoneLight} />
      </Pressable>
      {error ? (
        <T variant="small" color={colors.pomegranate}>
          {error}
        </T>
      ) : null}

      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.lime }}>
          <View style={styles.modalHeader}>
            <T variant="h2">{label}</T>
            <Pressable accessibilityRole="button" accessibilityLabel="Fermer" onPress={() => setOpen(false)} hitSlop={12}>
              <Ionicons name="close" size={28} color={colors.ink} />
            </Pressable>
          </View>
          <View style={{ paddingHorizontal: space.lg }}>
            <TextInput
              autoFocus
              value={query}
              onChangeText={setQuery}
              placeholder="Ville, quartier…"
              placeholderTextColor={colors.stoneLight}
              accessibilityLabel="Rechercher un lieu"
              style={styles.search}
            />
          </View>
          <FlatList
            data={results}
            keyExtractor={(p) => p.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: space.lg, gap: space.xs }}
            ListEmptyComponent={
              <T variant="small" color={colors.stone}>
                Aucun lieu ne correspond. Essayez le nom de la ville la plus proche.
              </T>
            }
            renderItem={({ item }) => (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  onChange({ label: item.name, lat: item.lat, lng: item.lng });
                  setOpen(false);
                  setQuery('');
                }}
                style={({ pressed }) => [styles.placeRow, pressed && { backgroundColor: colors.line }]}
              >
                <Ionicons name="location-outline" size={20} color={colors.stone} />
                <View>
                  <T variant="bodyStrong">{item.name}</T>
                  <T variant="small" color={colors.stone}>
                    {item.region}
                  </T>
                </View>
              </Pressable>
            )}
          />
        </SafeAreaView>
      </Modal>
    </>
  );
}

/** Petits boutons − / + autour d'une valeur. */
export function Stepper({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  format = (v: number) => String(v),
  hideValue,
}: {
  /** La valeur est déjà affichée ailleurs (ex. le grand prix à côté). */
  hideValue?: boolean;
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  format?: (v: number) => string;
}) {
  return (
    <View style={styles.stepper} accessibilityLabel={`${label} : ${format(value)}`}>
      <StepButton icon="remove" label={`Diminuer ${label}`} disabled={value <= min} onPress={() => onChange(Math.max(min, value - step))} />
      {hideValue ? null : (
        <T variant="h3" style={{ minWidth: 64, textAlign: 'center' }}>
          {format(value)}
        </T>
      )}
      <StepButton icon="add" label={`Augmenter ${label}`} disabled={value >= max} onPress={() => onChange(Math.min(max, value + step))} />
    </View>
  );
}

function StepButton({ icon, label, disabled, onPress }: { icon: IconName; label: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.stepBtn, disabled && { opacity: 0.35 }, pressed && { backgroundColor: colors.line }]}
    >
      <Ionicons name={icon} size={22} color={colors.ink} />
    </Pressable>
  );
}

const DAYS = [
  { offset: 0, label: 'Aujourd’hui' },
  { offset: 1, label: 'Demain' },
  { offset: 2, label: 'Après-demain' },
];

/** Prochain quart d'heure, au moins 30 minutes dans le futur. */
export function defaultDeparture(): Date {
  const d = new Date(Date.now() + 30 * 60_000);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  return d;
}

/**
 * Date de départ : un jour parmi trois, puis l'heure par pas de 15 minutes.
 * Fonctionne pareil sur Android, iOS et web, sans sélecteur natif.
 */
export function DepartureField({ value, onChange }: { value: Date; onChange: (d: Date) => void }) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dayOffset = Math.round((new Date(value).setHours(0, 0, 0, 0) - today.getTime()) / 86_400_000);
  const minutes = value.getHours() * 60 + value.getMinutes();

  const earliest = defaultDeparture();
  const setDay = (offset: number) => {
    const d = new Date(today.getTime() + offset * 86_400_000);
    d.setHours(value.getHours(), value.getMinutes(), 0, 0);
    onChange(d < earliest ? earliest : d);
  };
  const setMinutes = (m: number) => {
    const d = new Date(value);
    d.setHours(Math.floor(m / 60), m % 60, 0, 0);
    onChange(d < earliest ? earliest : d);
  };
  const minMinutes = dayOffset === 0 ? earliest.getHours() * 60 + earliest.getMinutes() : 0;

  return (
    <View style={{ gap: space.sm }}>
      <T variant="smallStrong">Départ</T>
      <View style={styles.chips}>
        {DAYS.map((d) => {
          const active = d.offset === dayOffset;
          return (
            <Pressable
              key={d.offset}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              onPress={() => setDay(d.offset)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <T variant="smallStrong" color={active ? colors.white : colors.ink}>
                {d.label}
              </T>
            </Pressable>
          );
        })}
      </View>
      <View style={[styles.field, { justifyContent: 'space-between' }]}>
        <T variant="body" color={colors.stone}>
          Heure
        </T>
        <Stepper
          label="l’heure de départ"
          value={minutes}
          onChange={setMinutes}
          min={minMinutes}
          max={23 * 60 + 45}
          step={15}
          format={(m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`}
        />
      </View>
      <T variant="caption" color={colors.stone}>
        {formatDeparture(value)}
      </T>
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
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: space.lg,
  },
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
  placeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
  },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  stepBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  chips: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  chip: {
    paddingHorizontal: space.lg,
    minHeight: 40,
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  chipActive: { backgroundColor: colors.ink, borderColor: colors.ink },
});
