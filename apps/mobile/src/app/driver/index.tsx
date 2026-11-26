import { vehicleTypeLabel } from '@soussdrive/shared';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { RequestCard } from '@/components/ride';
import { Button, Card, EmptyState, ErrorText, Field, Loading, Screen, T } from '@/components/ui';
import { useFeed } from '@/hooks/api-hooks';
import { useAuth } from '@/providers/auth';
import { colors, space } from '@/theme/tokens';

/** BF5 : le conducteur consulte les demandes ouvertes qui correspondent à son véhicule. */
export default function Feed() {
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [near, setNear] = useState('');

  // Filtre appliqué après une courte pause de frappe.
  useEffect(() => {
    const t = setTimeout(() => setNear(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query]);

  const { data, isLoading, isError, error, refetch, isRefetching } = useFeed(near || undefined);
  const verified = user?.licenseStatus === 'APPROVED';
  const vehicle = user?.vehicle;

  return (
    <Screen refreshing={isRefetching} onRefresh={refetch}>
      <View style={{ gap: space.xs }}>
        <T variant="h1">Demandes</T>
        {vehicle ? (
          <T variant="small" color={colors.stone}>
            Demandes en {vehicleTypeLabel[vehicle.type].toLowerCase()} pour {vehicle.seats} place
            {vehicle.seats > 1 ? 's' : ''} maximum, par date de départ.
          </T>
        ) : null}
      </View>

      {!verified ? (
        <Card style={{ borderColor: colors.saffron, borderWidth: 1.5 }}>
          <T variant="bodyStrong">Votre permis n’est pas encore vérifié</T>
          <T variant="small" color={colors.stone}>
            Vous pouvez consulter les demandes, mais pas y répondre. Envoyez la photo de votre permis depuis votre
            profil.
          </T>
          <Button label="Aller au profil" kind="ghost" onPress={() => router.navigate('/driver/profile')} />
        </Card>
      ) : null}

      <Field
        label="Filtrer par ville"
        value={query}
        onChangeText={setQuery}
        placeholder="Agadir, Taroudant…"
        returnKeyType="search"
      />

      {isLoading ? <Loading /> : null}
      {isError ? <ErrorText>{(error as Error).message}</ErrorText> : null}
      {data && data.length === 0 ? (
        <EmptyState
          icon="hourglass-outline"
          title={near ? `Aucune demande autour de « ${near} »` : 'Aucune demande ouverte'}
          body="Les nouvelles demandes apparaissent ici automatiquement. Tirez vers le bas pour actualiser."
        />
      ) : null}
      {data?.map((r) => (
        <RequestCard key={r.id} request={r} perspective="driver" onPress={() => router.push(`/request/${r.id}`)} />
      ))}
    </Screen>
  );
}
