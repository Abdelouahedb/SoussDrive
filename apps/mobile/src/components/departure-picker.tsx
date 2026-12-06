import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { formatDeparture } from '@/lib/format';
import { colors, radius, space } from '@/theme/tokens';
import { Button, T } from './ui';

/** On peut réserver jusqu'à 60 jours à l'avance. */
const MAX_DAYS_AHEAD = 60;
const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);
const HOURS = Array.from({ length: 24 }, (_, i) => i);

const monthFmt = new Intl.DateTimeFormat('fr-MA', { month: 'long', year: 'numeric' });
const pad = (n: number) => String(n).padStart(2, '0');

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
function sameDay(a: Date, b: Date) {
  return startOfDay(a).getTime() === startOfDay(b).getTime();
}

/**
 * Fenêtre « Date et heure du départ » : un calendrier (jours passés et au-delà de 60 jours grisés),
 * puis l'heure et les minutes (par 5 minutes). Les horaires antérieurs à `earliest` sont grisés.
 */
export function DeparturePicker({
  visible,
  value,
  earliest,
  latest,
  title = 'Date et heure du départ',
  focus,
  onClose,
  onConfirm,
}: {
  visible: boolean;
  value: Date;
  earliest: Date;
  /** Dernier horaire permis (ex. le retour d'une excursion) ; les horaires au-delà sont grisés. */
  latest?: Date;
  title?: string;
  /** Partie à montrer en premier : le calendrier ou l'heure. */
  focus: 'date' | 'time';
  onClose: () => void;
  onConfirm: (d: Date) => void;
}) {
  // Brouillon modifié dans la fenêtre ; appliqué seulement sur « Valider ».
  const [draft, setDraft] = useState(value);
  const [month, setMonth] = useState(() => new Date(value.getFullYear(), value.getMonth(), 1));

  const today = startOfDay(new Date());
  const maxDay = new Date(today.getTime() + MAX_DAYS_AHEAD * 86_400_000);
  const lastDay = latest && latest < maxDay ? startOfDay(latest) : maxDay;
  const firstDay = startOfDay(earliest);
  const firstMonth = new Date(firstDay.getFullYear(), firstDay.getMonth(), 1);
  const lastMonth = new Date(lastDay.getFullYear(), lastDay.getMonth(), 1);

  /** Garde l'heure choisie mais ne sort jamais de `earliest` … `latest`. */
  const clamp = (d: Date) => (d < earliest ? new Date(earliest) : latest && d > latest ? new Date(latest) : d);

  const pickDay = (day: Date) => {
    const d = new Date(day);
    d.setHours(draft.getHours(), draft.getMinutes(), 0, 0);
    setDraft(clamp(d));
  };
  const pickHour = (h: number) => {
    const d = new Date(draft);
    d.setHours(h, draft.getMinutes(), 0, 0);
    // Si l'heure est aujourd'hui et les minutes déjà passées, on prend la première minute possible.
    setDraft(clamp(d));
  };
  const pickMinute = (m: number) => {
    const d = new Date(draft);
    d.setMinutes(m, 0, 0);
    setDraft(clamp(d));
  };

  // Grille du mois : lundi en premier.
  const first = new Date(month);
  const lead = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = [
    ...Array<null>(lead).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1)),
  ];

  const isToday = sameDay(draft, earliest);
  const isLastDay = latest ? sameDay(draft, latest) : false;
  const hourDisabled = (h: number) =>
    (isToday && h < earliest.getHours()) || (isLastDay && latest !== undefined && h > latest.getHours());
  const minuteDisabled = (m: number) =>
    (isToday && draft.getHours() === earliest.getHours() && m < earliest.getMinutes()) ||
    (isLastDay && latest !== undefined && draft.getHours() === latest.getHours() && m > latest.getMinutes());

  const calendarSection = (
    <View style={{ gap: space.sm }}>
            <View style={styles.monthBar}>
              <MonthArrow
                icon="chevron-back"
                label="Mois précédent"
                disabled={month <= firstMonth}
                onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
              />
              <T variant="h3" style={{ textTransform: 'capitalize' }}>
                {monthFmt.format(month)}
              </T>
              <MonthArrow
                icon="chevron-forward"
                label="Mois suivant"
                disabled={month >= lastMonth}
                onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
              />
            </View>

            <View style={styles.grid}>
              {WEEKDAYS.map((w, i) => (
                <View key={`w${i}`} style={styles.cell}>
                  <T variant="caption" color={colors.stone}>
                    {w}
                  </T>
                </View>
              ))}
              {cells.map((day, i) => {
                if (!day) return <View key={`e${i}`} style={styles.cell} />;
                const disabled = day < firstDay || day > lastDay;
                const selected = sameDay(day, draft);
                const isTodayCell = sameDay(day, today);
                return (
                  <View key={day.toISOString()} style={styles.cell}>
                    <Pressable
                      disabled={disabled}
                      onPress={() => pickDay(day)}
                      accessibilityRole="button"
                      accessibilityState={{ selected, disabled }}
                      accessibilityLabel={day.toLocaleDateString('fr-MA', { weekday: 'long', day: 'numeric', month: 'long' })}
                      style={[styles.day, selected && styles.selected, isTodayCell && !selected && styles.todayRing]}
                    >
                      <T
                        variant={selected ? 'smallStrong' : 'small'}
                        color={selected ? colors.white : disabled ? colors.line : colors.ink}
                      >
                        {day.getDate()}
                      </T>
                    </Pressable>
                  </View>
                );
              })}
            </View>
    </View>
  );

  const timeSection = (
    <View style={{ gap: space.sm }}>
            <T variant="smallStrong">
              Heure
            </T>
            <View style={styles.chips}>
              {HOURS.map((h) => {
                const selected = draft.getHours() === h;
                const disabled = hourDisabled(h);
                return (
                  <Chip key={h} label={`${pad(h)} h`} selected={selected} disabled={disabled} onPress={() => pickHour(h)} />
                );
              })}
            </View>

            <T variant="smallStrong" style={{ marginTop: space.sm }}>
              Minutes
            </T>
            <View style={styles.chips}>
              {MINUTES.map((m) => (
                <Chip
                  key={m}
                  label={pad(m)}
                  selected={draft.getMinutes() === m}
                  disabled={minuteDisabled(m)}
                  onPress={() => pickMinute(m)}
                />
              ))}
            </View>
    </View>
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
      onShow={() => {
        setDraft(value);
        setMonth(new Date(value.getFullYear(), value.getMonth(), 1));
      }}
    >
      <SafeAreaProvider>
        <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
          <View style={styles.header}>
            <T variant="h2" style={{ flex: 1 }}>
              {title}
            </T>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Fermer" hitSlop={12}>
              <Ionicons name="close" size={28} color={colors.ink} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            {focus === 'time' ? (
              <>
                {timeSection}
                {calendarSection}
              </>
            ) : (
              <>
                {calendarSection}
                {timeSection}
              </>
            )}
          </ScrollView>

          <View style={styles.footer}>
            <T variant="bodyStrong" style={{ textAlign: 'center' }}>
              {formatDeparture(draft)}
            </T>
            <Button label="Valider" onPress={() => onConfirm(clamp(draft))} />
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

function MonthArrow({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: 'chevron-back' | 'chevron-forward';
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      hitSlop={8}
      style={[styles.arrow, disabled && { opacity: 0.3 }]}
    >
      <Ionicons name={icon} size={20} color={colors.ink} />
    </Pressable>
  );
}

function Chip({
  label,
  selected,
  disabled,
  onPress,
}: {
  label: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      style={[styles.chip, selected && styles.selected, disabled && { opacity: 0.3 }]}
    >
      <T variant="smallStrong" color={selected ? colors.white : colors.ink}>
        {label}
      </T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.lime },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  body: { paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.xl },
  monthBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrow: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center' },
  day: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  todayRing: { borderWidth: 1.5, borderColor: colors.ink },
  selected: { backgroundColor: colors.ink, borderColor: colors.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    minWidth: 56,
    minHeight: 40,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    gap: space.md,
    padding: space.lg,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.surface,
  },
});
