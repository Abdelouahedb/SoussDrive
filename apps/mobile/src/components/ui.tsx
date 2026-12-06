import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts, radius, space, type } from '@/theme/tokens';

export type IconName = ComponentProps<typeof Ionicons>['name'];

type Variant = keyof typeof type;

export function T({
  variant = 'body',
  color = colors.ink,
  style,
  ...rest
}: TextProps & { variant?: Variant; color?: string }) {
  return <Text {...rest} style={[type[variant] as TextStyle, { color }, style]} />;
}

/** Écran défilant avec marges et rafraîchissement par glissement. */
export function Screen({
  children,
  refreshing,
  onRefresh,
  edges = ['top'],
  contentStyle,
}: {
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  edges?: ('top' | 'bottom')[];
  contentStyle?: StyleProp<ViewStyle>;
}) {
  return (
    <SafeAreaView style={styles.screen} edges={edges}>
      <ScrollView
        contentContainerStyle={[styles.screenContent, contentStyle]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          onRefresh ? (
            <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.ink} />
          ) : undefined
        }
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

type ButtonKind = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'onDark';

export function Button({
  label,
  onPress,
  kind = 'primary',
  icon,
  loading,
  disabled,
  style,
  accessibilityHint,
}: {
  label: string;
  onPress?: () => void;
  kind?: ButtonKind;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
}) {
  const palette = buttonPalette[kind];
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      onPress={onPress}
      disabled={inactive}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: palette.bg, borderColor: palette.border },
        pressed && !inactive && { transform: [{ scale: 0.98 }], opacity: 0.92 },
        inactive && { opacity: 0.5 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={palette.fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={20} color={palette.fg} /> : null}
          <T variant="bodyStrong" color={palette.fg}>
            {label}
          </T>
        </>
      )}
    </Pressable>
  );
}

const buttonPalette: Record<ButtonKind, { bg: string; fg: string; border: string }> = {
  primary: { bg: colors.saffron, fg: colors.ink, border: colors.saffron },
  secondary: { bg: colors.ink, fg: colors.white, border: colors.ink },
  ghost: { bg: 'transparent', fg: colors.ink, border: colors.line },
  danger: { bg: 'transparent', fg: colors.pomegranate, border: colors.pomegranateSoft },
  success: { bg: colors.argan, fg: colors.white, border: colors.argan },
  onDark: { bg: 'transparent', fg: colors.white, border: '#3A4A6E' },
};

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Field({
  label,
  error,
  hint,
  style,
  ...input
}: TextInputProps & { label: string; error?: string; hint?: string }) {
  return (
    <View style={{ gap: space.xs }}>
      <T variant="smallStrong">{label}</T>
      <TextInput
        placeholderTextColor={colors.stoneLight}
        accessibilityLabel={label}
        {...input}
        style={[styles.input, error ? { borderColor: colors.pomegranate } : null, style]}
      />
      {error ? <ErrorText>{error}</ErrorText> : hint ? <T variant="caption" color={colors.stone}>{hint}</T> : null}
    </View>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  return (
    <T variant="small" color={colors.pomegranate} accessibilityRole="alert">
      {children}
    </T>
  );
}

/** Choix exclusif entre quelques options (ex. voiture / moto). */
export function Segmented<V extends string>({
  options,
  value,
  onChange,
  label,
  hideLabel,
}: {
  options: { value: V; label: string; icon?: IconName }[];
  value: V;
  onChange: (v: V) => void;
  label: string;
  /** Libellé lu par les lecteurs d'écran seulement, quand les options parlent d'elles-mêmes. */
  hideLabel?: boolean;
}) {
  return (
    <View style={{ gap: space.xs }}>
      {hideLabel ? null : <T variant="smallStrong">{label}</T>}
      <View style={styles.segmented} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((o) => {
          const active = o.value === value;
          return (
            <Pressable
              key={o.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              onPress={() => onChange(o.value)}
              style={[styles.segment, active && styles.segmentActive]}
            >
              {o.icon ? <Ionicons name={o.icon} size={18} color={active ? colors.white : colors.ink} /> : null}
              <T variant="smallStrong" color={active ? colors.white : colors.ink}>
                {o.label}
              </T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function Pill({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'saffron' | 'argan' | 'danger' | 'ink' }) {
  const map = {
    neutral: { bg: colors.lime, fg: colors.stone },
    saffron: { bg: colors.saffronSoft, fg: '#7A5500' },
    argan: { bg: colors.arganSoft, fg: colors.argan },
    danger: { bg: colors.pomegranateSoft, fg: colors.pomegranate },
    ink: { bg: colors.ink, fg: colors.white },
  }[tone];
  return (
    <View style={[styles.pill, { backgroundColor: map.bg }]}>
      <T variant="caption" color={map.fg}>
        {label}
      </T>
    </View>
  );
}

export function Stars({ value, size = 14, count }: { value: number; size?: number; count?: number }) {
  if (count === 0) {
    return (
      <T variant="caption" color={colors.stone}>
        Nouveau sur SoussDrive
      </T>
    );
  }
  return (
    <View style={styles.row} accessibilityLabel={`Note ${value.toFixed(1)} sur 5`}>
      <Ionicons name="star" size={size} color={colors.saffron} />
      <T variant="smallStrong">{value.toFixed(1).replace('.', ',')}</T>
      {count !== undefined ? (
        <T variant="small" color={colors.stone}>
          ({count})
        </T>
      ) : null}
    </View>
  );
}

export function Avatar({ name, size = 44 }: { name: string; size?: number }) {
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      <T variant="smallStrong" color={colors.white} style={{ fontSize: size * 0.36 }}>
        {initials}
      </T>
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon: IconName;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.empty}>
      <Ionicons name={icon} size={36} color={colors.stoneLight} />
      <T variant="h3" style={{ textAlign: 'center' }}>
        {title}
      </T>
      <T variant="small" color={colors.stone} style={{ textAlign: 'center', maxWidth: 300 }}>
        {body}
      </T>
      {action}
    </View>
  );
}

export function Loading() {
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.ink} />
    </View>
  );
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <View style={[styles.row, { justifyContent: 'space-between', marginTop: space.sm }]}>
      <T variant="h3">{children}</T>
      {aside}
    </View>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.lime },
  screenContent: { padding: space.lg, gap: space.lg, paddingBottom: space.xxxl },
  button: {
    minHeight: 52,
    borderRadius: radius.pill,
    paddingHorizontal: space.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    borderWidth: 1.5,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: space.md,
    borderWidth: 1,
    borderColor: colors.line,
  },
  input: {
    minHeight: 52,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
  },
  segmented: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.line,
    padding: 4,
    gap: 4,
  },
  segment: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
  },
  segmentActive: { backgroundColor: colors.ink },
  pill: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  avatar: { backgroundColor: colors.inkSoft, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.xxxl, paddingHorizontal: space.lg },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxxl },
});
