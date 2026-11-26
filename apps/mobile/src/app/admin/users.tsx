import { licenseStatusLabel, type AdminUserDto } from '@soussdrive/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { Card, EmptyState, ErrorText, Field, Loading, Pill, Screen, Segmented, Stars, T } from '@/components/ui';
import { VerifiedEmailBadge } from '@/components/email-verification';
import { useAdminUsers } from '@/hooks/api-hooks';
import { api, ApiError } from '@/lib/api';
import { formatPhone } from '@/lib/format';
import { colors, space } from '@/theme/tokens';

type RoleFilter = 'ALL' | 'CLIENT' | 'DRIVER';
const roleLabel = { CLIENT: 'Client', DRIVER: 'Conducteur', ADMIN: 'Admin' } as const;

/** F7 : liste des utilisateurs, recherche et suspension de compte. */
export default function AdminUsers() {
  const [role, setRole] = useState<RoleFilter>('ALL');
  const [query, setQuery] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQ(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query]);
  const { data, isLoading, refetch, isRefetching } = useAdminUsers({ role: role === 'ALL' ? undefined : role, q: q || undefined });

  return (
    <Screen refreshing={isRefetching} onRefresh={refetch}>
      <T variant="h1">Utilisateurs</T>
      <Segmented
        label="Afficher"
        value={role}
        onChange={setRole}
        options={[
          { value: 'ALL', label: 'Tous' },
          { value: 'CLIENT', label: 'Clients' },
          { value: 'DRIVER', label: 'Conducteurs' },
        ]}
      />
      <Field label="Rechercher" value={query} onChangeText={setQuery} placeholder="Nom ou numéro" />
      {isLoading ? <Loading /> : null}
      {data?.length === 0 ? <EmptyState icon="people-outline" title="Aucun utilisateur trouvé" body="Essayez un autre nom ou numéro." /> : null}
      {data?.map((u) => <UserRow key={u.id} user={u} />)}
    </Screen>
  );
}

function UserRow({ user }: { user: AdminUserDto }) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(user.isActive);

  const toggle = async (next: boolean) => {
    setActive(next);
    setError(null);
    try {
      await api(`/admin/users/${user.id}/active`, { method: 'PATCH', body: { isActive: next } });
      await qc.invalidateQueries({ queryKey: ['admin'] });
    } catch (e) {
      setActive(!next);
      setError(e instanceof ApiError ? e.message : 'La modification a échoué.');
    }
  };

  return (
    <Card style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="bodyStrong">{user.fullName}</T>
          <T variant="small" color={colors.stone}>
            {formatPhone(user.phone)}
          </T>
          <Stars value={user.ratingAvg} count={user.ratingCount} />
          {user.email ? (
            <T variant="small" color={colors.stone}>
              {user.email}
            </T>
          ) : null}
          {user.emailVerified ? <VerifiedEmailBadge /> : null}
        </View>
        <Pill tone={user.role === 'DRIVER' ? 'ink' : 'neutral'} label={roleLabel[user.role]} />
      </View>
      {user.licenseStatus ? (
        <T variant="small" color={colors.stone}>
          {licenseStatusLabel[user.licenseStatus]}
        </T>
      ) : null}
      {user.role !== 'ADMIN' ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <T variant="small" color={active ? colors.ink : colors.pomegranate}>
            {active ? 'Compte actif' : 'Compte suspendu'}
          </T>
          <Switch
            value={active}
            onValueChange={toggle}
            trackColor={{ true: colors.argan, false: colors.line }}
            accessibilityLabel={`Compte de ${user.fullName} actif`}
          />
        </View>
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </Card>
  );
}
