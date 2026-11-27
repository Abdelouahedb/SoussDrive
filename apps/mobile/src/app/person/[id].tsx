import { Ionicons } from '@expo/vector-icons';
import { licenseStatusLabel, vehicleTypeLabel } from '@soussdrive/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { VerifiedEmailBadge } from '@/components/email-verification';
import { Price, RouteLine, StatusPill } from '@/components/ride';
import { Avatar, Button, Card, ErrorText, Loading, Pill, Screen, SectionTitle, Stars, T } from '@/components/ui';
import { usePublicProfile, useRequest, useReviews } from '@/hooks/api-hooks';
import { formatDeparture, formatKm, formatPhone, plural } from '@/lib/format';
import { colors, space } from '@/theme/tokens';

/**
 * Profil de l'autre personne d'une course (conducteur ou client), ouvert depuis la messagerie :
 * qui elle est, la course en commun, et les avis laissés par les autres utilisateurs.
 */
export default function PersonProfile() {
  const { id, ride: rideId } = useLocalSearchParams<{ id: string; ride?: string }>();
  const profile = usePublicProfile(id);
  const reviews = useReviews(id);
  const ride = useRequest(rideId ?? '');
  const p = profile.data;
  const r = rideId ? ride.data : undefined;

  if (profile.isLoading) return <Loading />;
  if (profile.isError || !p) {
    return (
      <Screen edges={[]}>
        <ErrorText>Ce profil n’a pas pu être chargé.</ErrorText>
      </Screen>
    );
  }

  const isDriver = p.role === 'DRIVER';
  const license = p.licenseStatus;

  return (
    <Screen
      edges={[]}
      refreshing={profile.isRefetching || reviews.isRefetching}
      onRefresh={() => {
        void profile.refetch();
        void reviews.refetch();
        if (rideId) void ride.refetch();
      }}
    >
      <View style={styles.identity}>
        <Avatar name={p.fullName} size={84} />
        <T variant="h2" style={{ textAlign: 'center' }}>
          {p.fullName}
        </T>
        <View style={styles.badges}>
          <Pill tone={isDriver ? 'ink' : 'neutral'} label={isDriver ? 'Conducteur' : 'Passager'} />
          {isDriver && license === 'APPROVED' ? <Pill tone="argan" label="Permis vérifié" /> : null}
        </View>
        <Stars value={p.ratingAvg} count={p.ratingCount} size={16} />
        {p.emailVerified ? <VerifiedEmailBadge /> : null}
      </View>

      {r?.counterpartPhone ? (
        <View style={styles.actions}>
          <Button
            label="Appeler"
            icon="call"
            kind="secondary"
            style={{ flex: 1 }}
            onPress={() => Linking.openURL(`tel:${r.counterpartPhone}`)}
            accessibilityHint={`Appelle le ${formatPhone(r.counterpartPhone)}`}
          />
          <Button label="Message" icon="chatbubbles" kind="ghost" style={{ flex: 1 }} onPress={() => router.back()} />
        </View>
      ) : null}

      {isDriver && p.vehicle ? (
        <Card>
          <T variant="smallStrong" color={colors.stone}>
            Véhicule
          </T>
          <View style={styles.vehicle}>
            <View style={styles.vehicleIcon}>
              <Ionicons name={p.vehicle.type === 'CAR' ? 'car' : 'bicycle'} size={22} color={colors.ink} />
            </View>
            <View style={{ flex: 1 }}>
              <T variant="bodyStrong">{p.vehicle.model}</T>
              <T variant="small" color={colors.stone}>
                {vehicleTypeLabel[p.vehicle.type]}, plaque {p.vehicle.plate}, {plural(p.vehicle.seats, 'place', 'places')}
              </T>
            </View>
          </View>
          {license && license !== 'APPROVED' ? (
            <T variant="caption" color={colors.stone}>
              {licenseStatusLabel[license]}
            </T>
          ) : null}
        </Card>
      ) : null}

      {r ? (
        <>
          <SectionTitle>Votre course</SectionTitle>
          <Pressable
            onPress={() => router.push(`/request/${r.id}`)}
            accessibilityRole="button"
            accessibilityLabel={`Course de ${r.origin.label} à ${r.destination.label}, voir les détails`}
            style={({ pressed }) => [pressed && { opacity: 0.85 }]}
          >
            <Card>
              <View style={styles.between}>
                <T variant="smallStrong" color={colors.stone}>
                  {formatDeparture(r.departureAt)}
                </T>
                <StatusPill status={r.status} />
              </View>
              <RouteLine from={r.origin.label} to={r.destination.label} compact />
              <View style={styles.between}>
                <T variant="small" color={colors.stone}>
                  {vehicleTypeLabel[r.vehicleType]}, {plural(r.seats, 'place', 'places')}, {formatKm(r.distanceKm)}
                </T>
                <Price value={r.finalPriceMad ?? r.priceMad} size="sm" />
              </View>
              <View style={styles.link}>
                <T variant="smallStrong">Voir la course sur la carte</T>
                <Ionicons name="chevron-forward" size={18} color={colors.ink} />
              </View>
            </Card>
          </Pressable>
        </>
      ) : null}

      <SectionTitle>
        Avis {p.ratingCount ? `(${p.ratingCount})` : ''}
      </SectionTitle>
      {reviews.data?.length === 0 ? (
        <T variant="small" color={colors.stone}>
          {p.fullName.split(' ')[0]} n’a pas encore reçu d’avis.
        </T>
      ) : null}
      {reviews.data?.map((rv) => (
        <Card key={rv.id} style={{ gap: space.xs }}>
          <View style={styles.between}>
            <T variant="smallStrong">{rv.author.fullName}</T>
            <Stars value={rv.stars} />
          </View>
          {rv.comment ? <T variant="small">{rv.comment}</T> : null}
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  identity: { alignItems: 'center', gap: space.sm, paddingTop: space.sm },
  badges: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: space.sm },
  vehicle: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  vehicleIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.md },
  link: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: space.md,
  },
});
