import { router } from 'expo-router';
import { RequestCard } from '@/components/ride';
import { Button, EmptyState, ErrorText, Loading, Screen, SectionTitle, T } from '@/components/ui';
import { useDriverRides } from '@/hooks/api-hooks';

export default function DriverRides() {
  const { data, isLoading, isError, error, refetch, isRefetching } = useDriverRides();
  const current = data?.filter((r) => ['MATCHED', 'IN_PROGRESS', 'COMPLETED'].includes(r.status)) ?? [];
  const waiting = data?.filter((r) => r.status === 'OPEN') ?? [];
  const past = data?.filter((r) => ['CONFIRMED', 'CANCELLED'].includes(r.status)) ?? [];
  const open = (id: string) => router.push(`/request/${id}`);

  return (
    <Screen refreshing={isRefetching} onRefresh={refetch}>
      <T variant="h1">Mes courses</T>
      {isLoading ? <Loading /> : null}
      {isError ? <ErrorText>{(error as Error).message}</ErrorText> : null}
      {data && data.length === 0 ? (
        <EmptyState
          icon="car-outline"
          title="Pas encore de course"
          body="Répondez à une demande : quand le client accepte votre offre, la course apparaît ici."
          action={<Button label="Voir les demandes" onPress={() => router.navigate('/driver')} />}
        />
      ) : null}

      {current.length ? <SectionTitle>À assurer</SectionTitle> : null}
      {current.map((r) => (
        <RequestCard key={r.id} request={r} perspective="driver" onPress={() => open(r.id)} />
      ))}
      {waiting.length ? <SectionTitle>Offres en attente de réponse</SectionTitle> : null}
      {waiting.map((r) => (
        <RequestCard key={r.id} request={r} perspective="driver" onPress={() => open(r.id)} />
      ))}
      {past.length ? <SectionTitle>Historique</SectionTitle> : null}
      {past.map((r) => (
        <RequestCard key={r.id} request={r} perspective="driver" onPress={() => open(r.id)} />
      ))}
    </Screen>
  );
}
