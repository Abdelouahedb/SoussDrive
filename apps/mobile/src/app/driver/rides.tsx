import { offerStatusLabel, type DriverOfferDto } from '@soussdrive/shared';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { RequestCard } from '@/components/ride';
import { Button, Card, EmptyState, ErrorText, Loading, Pill, Screen, SectionTitle, T } from '@/components/ui';
import { useDriverRides, useMyOffers } from '@/hooks/api-hooks';
import { formatDeparture } from '@/lib/format';
import { colors, space } from '@/theme/tokens';

export default function DriverRides() {
  const { data, isLoading, isError, error, refetch, isRefetching } = useDriverRides();
  const offers = useMyOffers();
  const current = data?.filter((r) => ['MATCHED', 'IN_PROGRESS', 'COMPLETED'].includes(r.status)) ?? [];
  const waiting = data?.filter((r) => r.status === 'OPEN') ?? [];
  const past = data?.filter((r) => ['CONFIRMED', 'CANCELLED'].includes(r.status)) ?? [];
  const open = (id: string) => router.push(`/request/${id}`);
  const refresh = () => {
    void refetch();
    void offers.refetch();
  };

  return (
    <Screen refreshing={isRefetching || offers.isRefetching} onRefresh={refresh}>
      <T variant="h1">Mes courses</T>
      {isLoading ? <Loading /> : null}
      {isError ? <ErrorText>{(error as Error).message}</ErrorText> : null}
      {data && data.length === 0 && offers.data?.length === 0 ? (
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

      {offers.data?.length ? <SectionTitle>Mes propositions</SectionTitle> : null}
      {offers.data?.map((o) => (
        <OfferRow key={o.id} offer={o} onPress={() => open(o.request.id)} />
      ))}
    </Screen>
  );
}

const offerTone = { PENDING: 'saffron', ACCEPTED: 'argan', DECLINED: 'danger', WITHDRAWN: 'neutral', CLOSED: 'neutral' } as const;

/** Une proposition envoyée : trajet, date, prix proposé et statut actuel. */
function OfferRow({ offer, onPress }: { offer: DriverOfferDto; onPress: () => void }) {
  const r = offer.request;
  return (
    <Pressable onPress={onPress} accessibilityRole="button">
      <Card style={{ gap: space.xs }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm }}>
          <T variant="bodyStrong" style={{ flexShrink: 1 }}>
            {r.originLabel} → {r.destLabel}
          </T>
          <Pill tone={offerTone[offer.status]} label={offerStatusLabel[offer.status]} />
        </View>
        <T variant="small" color={colors.stone}>
          {formatDeparture(r.departureAt)} · {r.client.fullName}
        </T>
        <T variant="small">
          Votre prix : {offer.priceMad} MAD{offer.priceMad > r.priceMad ? ` (client : ${r.priceMad} MAD)` : ''}
        </T>
      </Card>
    </Pressable>
  );
}
