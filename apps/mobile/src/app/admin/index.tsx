import type { AdminUserDto } from '@soussdrive/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, EmptyState, ErrorText, Loading, Screen, SectionTitle, T } from '@/components/ui';
import { useAdminStats, useAdminUsers } from '@/hooks/api-hooks';
import { api, ApiError, session } from '@/lib/api';
import { API_URL } from '@/lib/config';
import { formatMad, formatPhone } from '@/lib/format';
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
      <T variant="h1">Tableau de bord</T>
      {stats.isLoading ? <Loading /> : null}
      {s ? (
        <View style={styles.grid}>
          <Stat label="Commissions à encaisser" value={formatMad(Math.round(s.commissionDueMad * 100) / 100)} wide />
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

function LicenseCard({ user }: { user: AdminUserDto }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<'APPROVED' | 'REJECTED' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const decide = async (decision: 'APPROVED' | 'REJECTED') => {
    setBusy(decision);
    setError(null);
    try {
      await api(`/admin/users/${user.id}/license`, { body: { decision } });
      await qc.invalidateQueries({ queryKey: ['admin'] });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'La décision n’a pas été enregistrée.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <View>
        <T variant="bodyStrong">{user.fullName}</T>
        <T variant="small" color={colors.stone}>
          {formatPhone(user.phone)}
          {user.vehicle ? `, ${user.vehicle.model}, plaque ${user.vehicle.plate}` : ''}
        </T>
      </View>
      {user.licensePhotoUrl ? (
        <Image
          source={{ uri: `${API_URL}${user.licensePhotoUrl}`, headers: { Authorization: `Bearer ${session.accessToken}` } }}
          style={styles.photo}
          contentFit="contain"
          accessibilityLabel={`Photo du permis de ${user.fullName}`}
        />
      ) : null}
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button label="Refuser" kind="danger" style={{ flex: 1 }} loading={busy === 'REJECTED'} disabled={!!busy} onPress={() => decide('REJECTED')} />
        <Button label="Valider" kind="success" style={{ flex: 1 }} loading={busy === 'APPROVED'} disabled={!!busy} onPress={() => decide('APPROVED')} />
      </View>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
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
  photo: { width: '100%', height: 220, borderRadius: radius.md, backgroundColor: colors.lime },
});
