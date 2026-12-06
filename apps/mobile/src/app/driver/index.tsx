import { busyWindow, vehicleTypeLabel } from '@soussdrive/shared';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { RequestCard } from '@/components/ride';
import { Button, Card, EmptyState, ErrorText, Field, Loading, Screen, Segmented, T } from '@/components/ui';
import { BalanceBanner } from '@/components/wallet';
import { useDriverRides, useFeed, useWallet } from '@/hooks/api-hooks';
import { useCurrentLocation } from '@/hooks/use-location';
import { formatTime } from '@/lib/format';
import { useAuth } from '@/providers/auth';
import { colors, space } from '@/theme/tokens';

type Sort = 'departure' | 'distance';

/** BF5 : le conducteur consulte les demandes ouvertes qui correspondent à son véhicule. */
export default function Feed() {
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [near, setNear] = useState('');
  const [sort, setSort] = useState<Sort>('departure');
  const loc = useCurrentLocation();
  const { locate } = loc;

  // Position demandée à l'ouverture : elle sert à afficher la distance jusqu'à chaque client.
  useEffect(() => {
    void locate();
  }, [locate]);

  // Filtre appliqué après une courte pause de frappe.
  useEffect(() => {
    const t = setTimeout(() => setNear(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query]);

  const { data, isLoading, isError, error, refetch, isRefetching } = useFeed({
    near: near || undefined,
    lat: loc.coords?.lat,
    lng: loc.coords?.lng,
    sort: loc.coords ? sort : 'departure',
  });
  const wallet = useWallet();
  const rides = useDriverRides();
  const excursion = rides.data?.find(
    (r) => r.tripType === 'ROUND_TRIP' && r.status === 'IN_PROGRESS' && r.driver?.id === user?.id,
  );
  const verified = user?.licenseStatus === 'APPROVED';
  const vehicle = user?.vehicle;

  return (
    <Screen
      refreshing={isRefetching}
      onRefresh={() => {
        void locate();
        void refetch();
        void wallet.refetch();
      }}
    >
      <View style={{ gap: space.xs }}>
        <T variant="h1">Demandes</T>
        {vehicle ? (
          <T variant="small" color={colors.stone}>
            Demandes en {vehicleTypeLabel[vehicle.type].toLowerCase()} pour {vehicle.seats} place
            {vehicle.seats > 1 ? 's' : ''} maximum.
          </T>
        ) : null}
      </View>

      {excursion ? (
        <Card style={{ backgroundColor: colors.arganSoft, borderColor: colors.arganSoft }}>
          <T variant="bodyStrong" color={colors.argan}>
            Excursion en cours jusqu’à {formatTime(busyWindow(excursion).end)} : les demandes reprennent après.
          </T>
        </Card>
      ) : null}

      <BalanceBanner />

      {!verified ? (
        <Card style={{ borderColor: colors.saffron, borderWidth: 1.5 }}>
          <T variant="bodyStrong">Votre permis n’est pas encore vérifié</T>
          <T variant="small" color={colors.stone}>
            Vous pouvez consulter les demandes, mais pas y répondre. Vérifiez votre permis (recto, verso et selfie)
            depuis votre profil.
          </T>
          <Button label="Aller au profil" kind="ghost" onPress={() => router.navigate('/driver/profile')} />
        </Card>
      ) : null}

      {loc.coords ? (
        <Segmented
          label="Trier par"
          value={sort}
          onChange={setSort}
          options={[
            { value: 'departure', label: 'Heure de départ', icon: 'time-outline' },
            { value: 'distance', label: 'Les plus proches', icon: 'navigate-outline' },
          ]}
        />
      ) : (
        <Card>
          <T variant="small" color={colors.stone}>
            {loc.loading
              ? 'Recherche de votre position…'
              : 'Activez la localisation pour voir à quelle distance se trouve chaque client.'}
          </T>
          {loc.error ? <ErrorText>{loc.error}</ErrorText> : null}
          {!loc.loading ? <Button label="Utiliser ma position" icon="locate" kind="ghost" onPress={locate} /> : null}
        </Card>
      )}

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
