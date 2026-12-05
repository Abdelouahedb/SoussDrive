import {
  FACE_MATCH_CAPTION,
  faceMatchLevel,
  faceMatchLevelLabel,
  faceMatchPercent,
  LicenseRejectReason,
  licenseRejectReasonLabel,
  type AdminUserDto,
  type FaceMatchLevel,
  type LicensePhoto,
  type ReviewLicenseInput,
} from '@soussdrive/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, EmptyState, ErrorText, Loading, Pill, Screen, SectionTitle, T } from '@/components/ui';
import { useAdminStats, useAdminUsers } from '@/hooks/api-hooks';
import { api, ApiError, session } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { useAuth } from '@/providers/auth';
import { API_URL } from '@/lib/config';
import { formatMad, formatPhone, formatShortDate } from '@/lib/format';
import { colors, radius, space } from '@/theme/tokens';

export default function AdminDashboard() {
  const stats = useAdminStats();
  const pending = useAdminUsers({ pendingLicense: true });
  const s = stats.data;

  return (
    <Screen
      refreshing={stats.isRefetching || pending.isRefetching}
      onRefresh={() => {
        void stats.refetch();
        void pending.refetch();
      }}
    >
      <View style={styles.header}>
        <T variant="h1">Tableau de bord</T>
        <SignOutButton />
      </View>
      {stats.isLoading ? <Loading /> : null}
      {s ? (
        <View style={styles.grid}>
          <Stat label="Soldes négatifs" value={formatMad(s.negativeBalancesMad)} wide />
          <Stat label="Soldes prépayés" value={formatMad(s.prepaidBalancesMad)} />
          <Stat label="Demandes ouvertes" value={String(s.openRequests)} />
          <Stat label="Courses terminées" value={String(s.completedRides)} />
          <Stat label="Utilisateurs" value={String(s.users)} />
          <Stat label="Conducteurs" value={String(s.drivers)} />
        </View>
      ) : null}

      <SectionTitle>Permis à vérifier</SectionTitle>
      {pending.data?.length === 0 ? (
        <EmptyState icon="shield-checkmark-outline" title="Rien à vérifier" body="Les nouveaux permis envoyés par les conducteurs apparaîtront ici." />
      ) : null}
      {pending.data?.map((u) => <LicenseCard key={u.id} user={u} />)}

    </Screen>
  );
}

function useAskSignOut() {
  const { signOut } = useAuth();
  return async () => {
    if (await confirmAction('Se déconnecter ?', 'Vous devrez saisir à nouveau votre numéro et votre mot de passe.', 'Se déconnecter')) {
      await signOut();
    }
  };
}

/** Icône de déconnexion dans l'en-tête, toujours visible (l'admin n'a pas d'onglet Profil). */
function SignOutButton() {
  const ask = useAskSignOut();
  return (
    <Pressable
      onPress={ask}
      accessibilityRole="button"
      accessibilityLabel="Se déconnecter"
      hitSlop={8}
      style={({ pressed }) => [styles.signOut, pressed && { backgroundColor: colors.pomegranateSoft }]}
    >
      <Ionicons name="log-out-outline" size={22} color={colors.pomegranate} />
    </Pressable>
  );
}

function Stat({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <View style={[styles.stat, wide && styles.statWide]}>
      <T variant={wide ? 'h1' : 'h2'} color={wide ? colors.ink : colors.ink}>
        {value}
      </T>
      <T variant="small" color={colors.stone}>
        {label}
      </T>
    </View>
  );
}

const PHOTOS: { key: LicensePhoto; label: string }[] = [
  { key: 'front', label: 'Recto' },
  { key: 'back', label: 'Verso' },
  { key: 'selfie', label: 'Selfie' },
];

const LEVEL_TONE: Record<FaceMatchLevel, 'argan' | 'saffron' | 'danger'> = { STRONG: 'argan', DOUBTFUL: 'saffron', WEAK: 'danger' };

const REJECT_REASONS = Object.values(LicenseRejectReason);

/**
 * Photo réservée à l'admin, demandée avec son jeton. Le paramètre v change à chaque envoi :
 * le cache d'images ne montre jamais les photos d'un ancien dossier, l'adresse restant la même.
 */
function photoSource(user: AdminUserDto, path: string) {
  const version = user.licenseSubmittedAt ? `?v=${Date.parse(user.licenseSubmittedAt)}` : '';
  return { uri: `${API_URL}${path}${version}`, headers: { Authorization: `Bearer ${session.accessToken}` } };
}

/** F8 : recto, verso, selfie et indice de ressemblance ; l'admin valide, ou refuse avec un motif que le conducteur verra. */
function LicenseCard({ user }: { user: AdminUserDto }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<'APPROVED' | LicenseRejectReason | null>(null);
  const [choosingReason, setChoosingReason] = useState(false);
  const [viewing, setViewing] = useState<LicensePhoto | null>(null);
  const [error, setError] = useState<string | null>(null);

  const decide = async (input: ReviewLicenseInput) => {
    setBusy(input.decision === 'APPROVED' ? 'APPROVED' : input.reason);
    setError(null);
    try {
      await api(`/admin/users/${user.id}/license`, { body: input });
      await qc.invalidateQueries({ queryKey: ['admin'] });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'La décision n’a pas été enregistrée.');
      // Dossier déjà décidé, par exemple par un autre admin : la liste se remet à jour et la carte disparaît.
      if (e instanceof ApiError && e.code === 'LICENSE_NOT_PENDING') void qc.invalidateQueries({ queryKey: ['admin'] });
    } finally {
      setBusy(null);
    }
  };

  const details = [
    formatPhone(user.phone),
    user.vehicle ? `${user.vehicle.model}, ${user.vehicle.plate}` : null,
    user.licenseSubmittedAt ? `envoyé le ${formatShortDate(user.licenseSubmittedAt)}` : null,
  ].filter(Boolean);
  const viewed = viewing ? user.licensePhotos?.[viewing] : null;

  return (
    <Card>
      <View>
        <T variant="bodyStrong">{user.fullName}</T>
        <T variant="small" color={colors.stone}>
          {details.join(' · ')}
        </T>
      </View>

      <View style={styles.thumbs}>
        {PHOTOS.map(({ key, label }) => {
          const path = user.licensePhotos?.[key];
          return (
            <Pressable
              key={key}
              onPress={() => setViewing(key)}
              disabled={!path}
              accessibilityRole="button"
              accessibilityLabel={path ? `Agrandir : ${label}` : `${label} : absente`}
              style={({ pressed }) => [styles.thumbBox, pressed && { opacity: 0.8 }]}
            >
              {path ? (
                <Image source={photoSource(user, path)} style={styles.thumb} contentFit="cover" />
              ) : (
                <View style={[styles.thumb, styles.missing]}>
                  <T variant="caption" color={colors.stone}>
                    Absente
                  </T>
                </View>
              )}
              <T variant="caption" color={colors.stone}>
                {label}
              </T>
            </Pressable>
          );
        })}
      </View>

      <FaceCheckLine user={user} />

      {choosingReason ? (
        <View style={{ gap: space.sm }}>
          <T variant="smallStrong">Motif du refus</T>
          {REJECT_REASONS.map((reason) => (
            <Button
              key={reason}
              label={licenseRejectReasonLabel[reason]}
              kind="secondary"
              loading={busy === reason}
              disabled={!!busy}
              onPress={() => decide({ decision: 'REJECTED', reason })}
            />
          ))}
          <Button label="Annuler" kind="ghost" disabled={!!busy} onPress={() => setChoosingReason(false)} />
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button label="Refuser" kind="danger" style={{ flex: 1 }} disabled={!!busy} onPress={() => setChoosingReason(true)} />
          <Button
            label="Valider"
            kind="success"
            style={{ flex: 1 }}
            loading={busy === 'APPROVED'}
            disabled={!!busy}
            onPress={() => decide({ decision: 'APPROVED' })}
          />
        </View>
      )}
      {error ? <ErrorText>{error}</ErrorText> : null}

      <Modal visible={!!viewed} animationType="fade" onRequestClose={() => setViewing(null)}>
        <SafeAreaView style={styles.viewer}>
          {viewed ? (
            <Image
              source={photoSource(user, viewed)}
              style={styles.full}
              contentFit="contain"
              accessibilityLabel={`${PHOTOS.find((p) => p.key === viewing)?.label} de ${user.fullName}`}
            />
          ) : null}
          <Button label="Fermer" kind="onDark" icon="close" onPress={() => setViewing(null)} />
        </SafeAreaView>
      </Modal>
    </Card>
  );
}

/** Indice de ressemblance entre le selfie et le recto, ou la raison de son absence. L'admin reste seul juge. */
function FaceCheckLine({ user }: { user: AdminUserDto }) {
  if (!user.faceCheck) return null;
  const similarity = user.faceCheck === 'COMPUTED' ? user.faceSimilarity : null;
  return (
    <View style={{ gap: space.xs }}>
      {similarity !== null ? (
        <View style={styles.similarity}>
          <T variant="bodyStrong">Ressemblance du visage : {faceMatchPercent(similarity)} %</T>
          <Pill tone={LEVEL_TONE[faceMatchLevel(similarity)]} label={faceMatchLevelLabel[faceMatchLevel(similarity)]} />
        </View>
      ) : (
        <View style={{ alignItems: 'flex-start' }}>
          <Pill label={user.faceCheck === 'NO_FACE_ON_LICENSE' ? 'Visage du permis non détecté' : 'Indice non calculé'} />
        </View>
      )}
      <T variant="caption" color={colors.stone}>
        {FACE_MATCH_CAPTION}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  signOut: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.pomegranateSoft,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  stat: {
    flexGrow: 1,
    flexBasis: '45%',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: space.lg,
    gap: 2,
  },
  statWide: { flexBasis: '100%', backgroundColor: colors.saffronSoft, borderColor: colors.saffronSoft },
  thumbs: { flexDirection: 'row', gap: space.sm },
  thumbBox: { flex: 1, maxWidth: 140, gap: space.xs, alignItems: 'center' },
  thumb: { width: '100%', aspectRatio: 1, borderRadius: radius.md, backgroundColor: colors.lime },
  missing: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line, borderStyle: 'dashed' },
  similarity: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  viewer: { flex: 1, backgroundColor: colors.ink, padding: space.lg, gap: space.lg },
  full: { flex: 1 },
});
