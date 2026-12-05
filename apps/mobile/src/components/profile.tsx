import { licenseRejectReasonLabel, licenseStatusLabel } from '@soussdrive/shared';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useEarnings, useReviews, useWallet } from '@/hooks/api-hooks';
import { confirmAction } from '@/lib/confirm';
import { formatMad, formatPhone } from '@/lib/format';
import { useAuth } from '@/providers/auth';
import { colors, space } from '@/theme/tokens';
import type { MeDto } from '@soussdrive/shared';
import { AccountSettings } from './account-settings';
import { EmailVerificationCard, VerifiedEmailBadge } from './email-verification';
import { Avatar, Button, Card, Pill, Screen, SectionTitle, Stars, T } from './ui';
import { WalletCard } from './wallet';

const reviewDate = new Intl.DateTimeFormat('fr-MA', { day: 'numeric', month: 'long', year: 'numeric' });

/** Profil commun : identité, note, avis reçus ; pour un conducteur, gains et permis. */
export function ProfileScreen() {
  const { user, signOut } = useAuth();
  const askSignOut = async () => {
    if (await confirmAction('Se déconnecter ?', 'Vous devrez saisir à nouveau votre numéro et votre mot de passe.', 'Se déconnecter')) {
      await signOut();
    }
  };
  const isDriver = user?.role === 'DRIVER';
  const earnings = useEarnings(isDriver);
  const reviews = useReviews(user?.id);
  const wallet = useWallet(isDriver);
  if (!user) return null;

  return (
    <Screen
      refreshing={earnings.isRefetching || reviews.isRefetching || wallet.isRefetching}
      onRefresh={() => {
        void earnings.refetch();
        void reviews.refetch();
        if (isDriver) void wallet.refetch();
      }}
    >
      <View style={styles.header}>
        <Avatar name={user.fullName} size={64} />
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="h2">{user.fullName}</T>
          <T variant="small" color={colors.stone}>
            {formatPhone(user.phone)}
          </T>
          <Stars value={user.ratingAvg} count={user.ratingCount} />
          {user.emailVerified ? <VerifiedEmailBadge /> : null}
        </View>
      </View>

      {isDriver ? <DriverSection user={user} /> : null}

      <EmailVerificationCard user={user} />

      <AccountSettings user={user} />

      {isDriver ? <WalletCard /> : null}

      {isDriver && earnings.data ? (
        <Card>
          <T variant="smallStrong" color={colors.stone}>
            Vos gains
          </T>
          <View style={styles.earnings}>
            <View>
              <T variant="price" color={colors.argan} style={{ fontSize: 36, lineHeight: 40 }}>
                {Math.round(earnings.data.netMad)}
              </T>
              <T variant="smallStrong" color={colors.argan}>
                MAD nets
              </T>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 2 }}>
              <T variant="small" color={colors.stone}>
                {earnings.data.rides} course{earnings.data.rides > 1 ? 's' : ''} confirmée{earnings.data.rides > 1 ? 's' : ''}
              </T>
              <T variant="small" color={colors.stone}>
                Total payé par les clients : {formatMad(earnings.data.grossMad)}
              </T>
              <T variant="small" color={colors.stone}>
                Commission SoussDrive : {formatMad(earnings.data.commissionMad)}
              </T>
            </View>
          </View>
        </Card>
      ) : null}

      <SectionTitle>Avis reçus</SectionTitle>
      {reviews.data?.length === 0 ? (
        <T variant="small" color={colors.stone}>
          Les avis apparaissent ici après vos premières courses.
        </T>
      ) : null}
      {reviews.data?.map((r) => (
        <Card key={r.id} style={{ gap: space.xs }}>
          <View style={styles.reviewHead}>
            <T variant="smallStrong">{r.author.fullName}</T>
            <Stars value={r.stars} />
          </View>
          <T variant="caption" color={colors.stone}>
            {reviewDate.format(new Date(r.createdAt))}
          </T>
          {r.comment ? <T variant="small">{r.comment}</T> : null}
        </Card>
      ))}

      <Button label="Se déconnecter" kind="danger" icon="log-out-outline" onPress={askSignOut} />
    </Screen>
  );
}

/** Texte sous le véhicule, selon l'état du permis ; le motif du dernier refus vient de l'admin. */
function licenseHint(user: MeDto): string {
  switch (user.licenseStatus ?? 'NONE') {
    case 'PENDING':
      return 'Votre dossier est en cours de vérification par l’équipe SoussDrive.';
    case 'REJECTED': {
      if (!user.licenseRejectReason) return 'Votre vérification a été refusée. Refaites-la avec des photos nettes.';
      const reason = licenseRejectReasonLabel[user.licenseRejectReason];
      return `Refusé : ${reason.charAt(0).toLowerCase()}${reason.slice(1)}. Refaites la vérification.`;
    }
    default:
      return 'Vérifiez votre permis (recto, verso et selfie) pour pouvoir répondre aux demandes.';
  }
}

function DriverSection({ user }: { user: MeDto }) {
  const status = user.licenseStatus ?? 'NONE';
  const tone = status === 'APPROVED' ? 'argan' : status === 'REJECTED' ? 'danger' : status === 'PENDING' ? 'saffron' : 'neutral';

  return (
    <Card>
      <View style={styles.reviewHead}>
        <T variant="smallStrong" color={colors.stone}>
          Véhicule
        </T>
        <Pill tone={tone} label={licenseStatusLabel[status]} />
      </View>
      {user.vehicle ? (
        <T variant="bodyStrong">
          {user.vehicle.model}, plaque {user.vehicle.plate}, {user.vehicle.seats} place{user.vehicle.seats > 1 ? 's' : ''}
        </T>
      ) : null}
      {status !== 'APPROVED' ? (
        <T variant="small" color={colors.stone}>
          {licenseHint(user)}
        </T>
      ) : null}
      {status === 'NONE' || status === 'REJECTED' ? (
        <Button
          label={status === 'NONE' ? 'Vérifier mon permis' : 'Refaire la vérification'}
          kind="secondary"
          icon="id-card-outline"
          onPress={() => router.push('/license')}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', gap: space.lg, alignItems: 'center' },
  earnings: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: space.md },
  reviewHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
