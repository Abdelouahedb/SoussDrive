import { router } from 'expo-router';
import { RequestCard } from '@/components/ride';
import { Button, EmptyState, ErrorText, Loading, Screen, SectionTitle, T } from '@/components/ui';
import { useMyRequests } from '@/hooks/api-hooks';

const ACTIVE = new Set(['OPEN', 'MATCHED', 'IN_PROGRESS', 'COMPLETED']);

export default function MyRequests() {
  const { data, isLoading, isError, error, refetch, isRefetching } = useMyRequests();
  const active = data?.filter((r) => ACTIVE.has(r.status)) ?? [];
  const past = data?.filter((r) => !ACTIVE.has(r.status)) ?? [];

  return (
    <Screen refreshing={isRefetching} onRefresh={refetch}>
      <T variant="h1">Mes demandes</T>
      {isLoading ? <Loading /> : null}
      {isError ? <ErrorText>{(error as Error).message}</ErrorText> : null}
      {data && data.length === 0 ? (
        <EmptyState
          icon="receipt-outline"
          title="Aucune demande pour l’instant"
          body="Publiez votre trajet et votre prix : les conducteurs disponibles vous répondront ici."
          action={<Button label="Publier une demande" onPress={() => router.navigate('/client')} />}
        />
      ) : null}
      {active.length ? <SectionTitle>En cours</SectionTitle> : null}
      {active.map((r) => (
        <RequestCard key={r.id} request={r} perspective="client" onPress={() => router.push(`/request/${r.id}`)} />
      ))}
      {past.length ? <SectionTitle>Historique</SectionTitle> : null}
      {past.map((r) => (
        <RequestCard key={r.id} request={r} perspective="client" onPress={() => router.push(`/request/${r.id}`)} />
      ))}
    </Screen>
  );
}
