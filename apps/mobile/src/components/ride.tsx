import { Ionicons } from '@expo/vector-icons';
import {
  requestStatusLabel,
  vehicleTypeLabel,
  type PublicUserDto,
  type RequestStatus,
  type RideRequestDto,
} from '@soussdrive/shared';
import { Pressable, StyleSheet, View } from 'react-native';
import { formatAway, formatDeparture, formatKm, plural } from '@/lib/format';
import { colors, radius, space } from '@/theme/tokens';
import { VerifiedEmailBadge } from './email-verification';
import { Avatar, Pill, Stars, T } from './ui';

/** Départ et arrivée reliés par un trait, comme sur un billet. */
export function RouteLine({ from, to, compact }: { from: string; to: string; compact?: boolean }) {
  return (
    <View style={styles.route} accessibilityLabel={`De ${from} à ${to}`}>
      <View style={styles.routeRail}>
        <View style={[styles.dot, { borderColor: colors.ink }]} />
        <View style={styles.rail} />
        <View style={[styles.dot, { backgroundColor: colors.ink, borderColor: colors.ink }]} />
      </View>
      <View style={{ flex: 1, justifyContent: 'space-between', gap: compact ? space.sm : space.lg }}>
        <T variant={compact ? 'bodyStrong' : 'h3'} numberOfLines={1}>
          {from}
        </T>
        <T variant={compact ? 'bodyStrong' : 'h3'} numberOfLines={1}>
          {to}
        </T>
      </View>
    </View>
  );
}

/** Montant en dirhams, dans la police d'affichage. */
export function Price({ value, size = 'md', color = colors.ink }: { value: number; size?: 'sm' | 'md' | 'lg'; color?: string }) {
  const fontSize = { sm: 20, md: 28, lg: 48 }[size];
  return (
    <View style={styles.priceRow} accessibilityLabel={`${value} dirhams`}>
      <T variant="price" color={color} style={{ fontSize, lineHeight: fontSize * 1.08 }}>
        {value}
      </T>
      <T variant="smallStrong" color={color} style={{ marginBottom: fontSize * 0.12 }}>
        MAD
      </T>
    </View>
  );
}

/**
 * Jauge du prix proposé par rapport au prix minimum : en dessous, la course n'est pas rentable
 * pour le conducteur ; plus on monte, plus la demande est attractive.
 */
export function PriceGauge({ price, min }: { price: number; min: number }) {
  const max = Math.max(min * 2, price);
  const pct = Math.min(1, Math.max(0, (price - min) / (max - min || 1)));
  const below = price < min;
  const label = below
    ? `${min - price} MAD sous le minimum`
    : pct < 0.15
      ? 'Au prix minimum'
      : pct < 0.5
        ? 'Prix correct'
        : 'Prix attractif pour les conducteurs';
  return (
    <View style={{ gap: space.xs }}>
      <View style={styles.gaugeTrack}>
        <View
          style={[
            styles.gaugeFill,
            { width: `${Math.max(4, pct * 100)}%`, backgroundColor: below ? colors.pomegranate : colors.saffron },
          ]}
        />
      </View>
      <View style={[styles.priceRow, { justifyContent: 'space-between' }]}>
        <T variant="caption" color={below ? colors.pomegranate : colors.stone}>
          {label}
        </T>
        <T variant="caption" color={colors.stone}>
          Minimum {min} MAD
        </T>
      </View>
    </View>
  );
}

const statusTone: Record<RequestStatus, 'neutral' | 'saffron' | 'argan' | 'danger' | 'ink'> = {
  OPEN: 'saffron',
  MATCHED: 'ink',
  IN_PROGRESS: 'ink',
  COMPLETED: 'saffron',
  CONFIRMED: 'argan',
  CANCELLED: 'danger',
};

export function StatusPill({ status }: { status: RequestStatus }) {
  return <Pill label={requestStatusLabel[status]} tone={statusTone[status]} />;
}

/** Carte d'une demande dans une liste (fil du conducteur, demandes du client). */
export function RequestCard({
  request,
  onPress,
  perspective,
}: {
  request: RideRequestDto;
  onPress: () => void;
  perspective: 'client' | 'driver';
}) {
  const r = request;
  const shownPrice = r.finalPriceMad ?? r.myOffer?.priceMad ?? r.priceMad;
  let badge: React.ReactNode = <StatusPill status={r.status} />;
  if (perspective === 'client' && r.status === 'OPEN' && r.pendingOffers > 0) {
    badge = <Pill tone="ink" label={plural(r.pendingOffers, 'offre reçue', 'offres reçues')} />;
  }
  if (perspective === 'driver' && r.status === 'OPEN' && r.myOffer) {
    badge = (
      <Pill
        tone={r.myOffer.status === 'DECLINED' ? 'danger' : 'neutral'}
        label={r.myOffer.status === 'DECLINED' ? 'Offre refusée' : `Votre offre : ${r.myOffer.priceMad} MAD`}
      />
    );
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Demande de ${r.origin.label} à ${r.destination.label}, ${formatDeparture(r.departureAt)}, ${shownPrice} dirhams`}
      style={({ pressed }) => [styles.ticket, pressed && { opacity: 0.9 }]}
    >
      <View style={styles.ticketMain}>
        <View style={[styles.priceRow, { justifyContent: 'space-between' }]}>
          <T variant="smallStrong" color={colors.stone}>
            {formatDeparture(r.departureAt)}
          </T>
          {badge}
        </View>
        <RouteLine from={r.origin.label} to={r.destination.label} compact />
        {perspective === 'driver' && r.pickupDistanceKm !== null ? (
          <View style={styles.away}>
            <Ionicons name="navigate" size={14} color={colors.ink} />
            <T variant="smallStrong">{formatAway(r.pickupDistanceKm, r.pickupEtaMin)}</T>
          </View>
        ) : null}
        <View style={styles.meta}>
          <Meta icon={r.vehicleType === 'CAR' ? 'car-outline' : 'bicycle-outline'} text={vehicleTypeLabel[r.vehicleType]} />
          <Meta icon="people-outline" text={plural(r.seats, 'place', 'places')} />
          <Meta icon="navigate-outline" text={formatKm(r.distanceKm)} />
        </View>
      </View>
      <View style={styles.ticketStub}>
        <Price value={shownPrice} size="sm" />
        {perspective === 'driver' && r.priceMad > r.minPriceMad ? (
          <T variant="caption" color={colors.argan}>
            +{r.priceMad - r.minPriceMad} au-dessus du minimum
          </T>
        ) : null}
      </View>
    </Pressable>
  );
}

function Meta({ icon, text }: { icon: React.ComponentProps<typeof Ionicons>['name']; text: string }) {
  return (
    <View style={styles.metaItem}>
      <Ionicons name={icon} size={16} color={colors.stone} />
      <T variant="small" color={colors.stone}>
        {text}
      </T>
    </View>
  );
}

/** Personne (client ou conducteur) avec sa note et, pour un conducteur, son véhicule. */
export function PersonRow({ person, caption }: { person: PublicUserDto; caption?: string }) {
  return (
    <View style={styles.person}>
      <Avatar name={person.fullName} />
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="bodyStrong">{person.fullName}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, flexWrap: 'wrap' }}>
          <Stars value={person.ratingAvg} count={person.ratingCount} />
          {person.emailVerified ? <VerifiedEmailBadge /> : null}
        </View>
        {person.vehicle ? (
          <T variant="small" color={colors.stone}>
            {person.vehicle.model}, plaque {person.vehicle.plate}
          </T>
        ) : null}
        {caption ? (
          <T variant="small" color={colors.stone}>
            {caption}
          </T>
        ) : null}
      </View>
    </View>
  );
}

const STEPS: { status: RequestStatus; label: string }[] = [
  { status: 'OPEN', label: 'Demande publiée' },
  { status: 'MATCHED', label: 'Conducteur choisi' },
  { status: 'IN_PROGRESS', label: 'Course commencée' },
  { status: 'COMPLETED', label: 'Arrivée signalée' },
  { status: 'CONFIRMED', label: 'Course confirmée' },
];

/** Étapes de la course : c'est une vraie séquence, d'où la numérotation. */
export function RideProgress({ status }: { status: RequestStatus }) {
  if (status === 'CANCELLED') return null;
  const current = STEPS.findIndex((s) => s.status === status);
  return (
    <View style={{ gap: 0 }} accessibilityLabel={`Étape ${current + 1} sur ${STEPS.length} : ${STEPS[current]?.label}`}>
      {STEPS.map((s, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <View key={s.status} style={styles.step}>
            <View style={{ alignItems: 'center' }}>
              <View
                style={[
                  styles.stepDot,
                  done && { backgroundColor: colors.argan, borderColor: colors.argan },
                  active && { backgroundColor: colors.ink, borderColor: colors.ink },
                ]}
              >
                {done ? (
                  <Ionicons name="checkmark" size={12} color={colors.white} />
                ) : (
                  <T variant="caption" color={active ? colors.white : colors.stoneLight}>
                    {i + 1}
                  </T>
                )}
              </View>
              {i < STEPS.length - 1 ? (
                <View style={[styles.stepLine, done && { backgroundColor: colors.argan }]} />
              ) : null}
            </View>
            <T
              variant={active ? 'bodyStrong' : 'small'}
              color={active ? colors.ink : done ? colors.stone : colors.stoneLight}
              style={{ paddingTop: 1 }}
            >
              {s.label}
            </T>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  route: { flexDirection: 'row', gap: space.md },
  routeRail: { alignItems: 'center', paddingVertical: 6, width: 12 },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2.5, backgroundColor: colors.surface },
  rail: { flex: 1, width: 2, backgroundColor: colors.ink, marginVertical: 2, minHeight: 14 },
  priceRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  gaugeTrack: { height: 8, borderRadius: radius.pill, backgroundColor: colors.line, overflow: 'hidden' },
  gaugeFill: { height: '100%', borderRadius: radius.pill },
  ticket: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
  },
  ticketMain: { padding: space.lg, gap: space.md },
  ticketStub: {
    borderTopWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.line,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  meta: { flexDirection: 'row', flexWrap: 'wrap', gap: space.lg },
  away: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: colors.saffronSoft,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  person: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  step: { flexDirection: 'row', gap: space.md, minHeight: 36 },
  stepDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepLine: { width: 2, flex: 1, backgroundColor: colors.line, minHeight: 12 },
});
