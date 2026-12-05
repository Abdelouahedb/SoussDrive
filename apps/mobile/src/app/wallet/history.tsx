import { Button, Card, EmptyState, ErrorText, Loading, Screen, T } from '@/components/ui';
import { WalletEntryRow } from '@/components/wallet';
import { useWallet } from '@/hooks/api-hooks';
import { formatMad } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { router } from 'expo-router';

/** Historique du solde prépayé : les 50 derniers mouvements. */
export default function WalletHistory() {
  const { data, isLoading, isError, error, refetch, isRefetching } = useWallet();

  if (isLoading) return <Loading />;
  if (isError || !data) {
    return (
      <Screen edges={[]}>
        <ErrorText>{(error as Error)?.message ?? 'Le solde est introuvable.'}</ErrorText>
      </Screen>
    );
  }

  return (
    <Screen edges={[]} refreshing={isRefetching} onRefresh={refetch}>
      <Card>
        <T variant="smallStrong" color={colors.stone}>
          Solde actuel
        </T>
        <T variant="price" color={data.balanceMad < 0 ? colors.pomegranate : colors.ink} style={{ fontSize: 36, lineHeight: 40 }}>
          {formatMad(data.balanceMad)}
        </T>
        <Button label="Recharger" icon="add-circle-outline" onPress={() => router.push('/wallet/top-up')} />
      </Card>
      {data.entries.length === 0 ? (
        <EmptyState icon="wallet-outline" title="Aucun mouvement" body="Vos recharges et commissions apparaîtront ici." />
      ) : (
        <Card>
          {data.entries.map((e) => (
            <WalletEntryRow key={e.id} entry={e} />
          ))}
        </Card>
      )}
    </Screen>
  );
}
