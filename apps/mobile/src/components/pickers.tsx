import { Ionicons } from '@expo/vector-icons';
import { returnWindow } from '@soussdrive/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { formatDeparture, formatOnSite, formatTime } from '@/lib/format';
import { colors, radius, space } from '@/theme/tokens';
import { DeparturePicker } from './departure-picker';
import { T, type IconName } from './ui';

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
  onPressValue,
  valueHint,
}: {
  /** La valeur est déjà affichée ailleurs (ex. le grand prix à côté). */
  hideValue?: boolean;
  /** Toucher la valeur ouvre un choix précis (ex. l'heure). */
  onPressValue?: () => void;
  valueHint?: string;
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
      {hideValue ? null : onPressValue ? (
        <Pressable
          onPress={onPressValue}
          accessibilityRole="button"
          accessibilityLabel={`${format(value)}, ${valueHint ?? 'modifier'}`}
          hitSlop={6}
          style={({ pressed }) => [styles.valueButton, pressed && { backgroundColor: colors.line }]}
        >
          <T variant="h3" style={{ textAlign: 'center' }}>
            {format(value)}
          </T>
        </Pressable>
      ) : (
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
];
const shortDay = new Intl.DateTimeFormat('fr-MA', { weekday: 'short', day: 'numeric', month: 'short' });

/** Prochain quart d'heure, au moins 30 minutes dans le futur. */
export function defaultDeparture(): Date {
  const d = new Date(Date.now() + 30 * 60_000);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  return d;
}

/**
 * Date de départ : aujourd'hui, demain ou un autre jour au calendrier ; l'heure se règle avec − / +
 * (par 15 minutes) ou en touchant l'heure pour la choisir précisément.
 * Fonctionne pareil sur Android, iOS et web, sans sélecteur natif.
 */
export function DepartureField({ value, onChange }: { value: Date; onChange: (d: Date) => void }) {
  const [picker, setPicker] = useState<'date' | 'time' | null>(null);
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
        <Pressable
          accessibilityRole="radio"
          accessibilityState={{ checked: dayOffset > 1 }}
          accessibilityLabel={dayOffset > 1 ? `Autre jour : ${shortDay.format(value)}, modifier` : 'Choisir un autre jour'}
          onPress={() => setPicker('date')}
          style={[styles.chip, styles.chipRow, dayOffset > 1 && styles.chipActive]}
        >
          <Ionicons name="calendar-outline" size={16} color={dayOffset > 1 ? colors.white : colors.ink} />
          <T variant="smallStrong" color={dayOffset > 1 ? colors.white : colors.ink}>
            {dayOffset > 1 ? shortDay.format(value) : 'Autre jour'}
          </T>
        </Pressable>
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
          onPressValue={() => setPicker('time')}
          valueHint="choisir l’heure"
        />
      </View>
      <T variant="caption" color={colors.stone}>
        {formatDeparture(value)}
      </T>
      <DeparturePicker
        visible={picker !== null}
        focus={picker ?? 'date'}
        value={value}
        earliest={earliest}
        onClose={() => setPicker(null)}
        onConfirm={(d) => {
          onChange(d);
          setPicker(null);
        }}
      />
    </View>
  );
}

/**
 * Heure du retour d'une excursion : l'heure à laquelle le conducteur reprend le client sur le lieu.
 * Bornée à la fenêtre permise (arrivée estimée + 30 min … départ + 14 h) ; sous le libellé, le temps sur place.
 * L'heure se règle avec − / + (par 15 minutes) ou en touchant l'heure pour la choisir précisément.
 */
export function ReturnField({
  value,
  onChange,
  departureAt,
  durationMin,
}: {
  value: Date;
  onChange: (d: Date) => void;
  departureAt: Date;
  durationMin: number;
}) {
  const [picker, setPicker] = useState(false);
  const { earliest, latest } = returnWindow(departureAt, durationMin);
  const onSiteMin = (value.getTime() - departureAt.getTime()) / 60_000 - durationMin;
  // Position dans la fenêtre, en minutes depuis le premier retour possible.
  const offset = Math.round((value.getTime() - earliest.getTime()) / 60_000);
  // Le stepper ne propose que des quarts d'heure : le premier à partir de « earliest », le dernier jusqu'à « latest ».
  const QUARTER = 15 * 60_000;
  const firstQuarter = Math.ceil(earliest.getTime() / QUARTER) * QUARTER;
  const lastQuarter = Math.max(firstQuarter, Math.floor(latest.getTime() / QUARTER) * QUARTER);
  const minOffset = Math.round((firstQuarter - earliest.getTime()) / 60_000);
  const maxOffset = Math.round((lastQuarter - earliest.getTime()) / 60_000);
  const snap = (m: number) => {
    const nearest = Math.round((earliest.getTime() + m * 60_000) / QUARTER) * QUARTER;
    return new Date(Math.min(Math.max(nearest, firstQuarter), lastQuarter));
  };

  return (
    <View style={{ gap: space.sm }}>
      <View>
        <T variant="smallStrong">Retour</T>
        <T variant="caption" color={colors.stone}>
          {formatOnSite(onSiteMin)}
        </T>
      </View>
      <View style={[styles.field, { justifyContent: 'space-between' }]}>
        <T variant="body" color={colors.stone}>
          Heure
        </T>
        <Stepper
          label="l’heure de retour"
          value={offset}
          onChange={(m) => onChange(snap(m))}
          min={minOffset}
          max={maxOffset}
          step={15}
          format={(m) => formatTime(new Date(earliest.getTime() + m * 60_000))}
          onPressValue={() => setPicker(true)}
          valueHint="choisir l’heure"
        />
      </View>
      <T variant="caption" color={colors.stone}>
        {formatDeparture(value)}
      </T>
      <DeparturePicker
        visible={picker}
        focus="time"
        title="Date et heure du retour"
        value={value}
        earliest={earliest}
        latest={latest}
        onClose={() => setPicker(false)}
        onConfirm={(d) => {
          onChange(d);
          setPicker(false);
        }}
      />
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
  chipRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  valueButton: {
    minWidth: 72,
    paddingHorizontal: space.sm,
    paddingVertical: 4,
    borderRadius: radius.sm,
    borderBottomWidth: 2,
    borderBottomColor: colors.saffron,
  },
});
