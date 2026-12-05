import { walletEntryKindLabel } from '@soussdrive/shared';
import type { WalletEntryDto } from '@soussdrive/shared';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useWallet } from '@/hooks/api-hooks';
import { formatDeparture, formatMad } from '@/lib/format';
import { colors, space } from '@/theme/tokens';
import { Button, Card, T } from './ui';

/** « +100,00 » ou « −10,00 » (vrai signe moins). */
function formatSigned(amountMad: number): string {
  const abs = Math.abs(amountMad).toFixed(2).replace('.', ',');
  return `${amountMad < 0 ? '−' : '+'}${abs}`;
}

function entryLabel(entry: WalletEntryDto): string {
  if (entry.kind === 'COMMISSION' && entry.ride) return `${entry.ride.origin} → ${entry.ride.destination}`;
  const base = walletEntryKindLabel[entry.kind];
  return (entry.kind === 'ADMIN_CREDIT' || entry.kind === 'ADMIN_DEBIT') && entry.note ? `${base} : ${entry.note}` : base;
}

/** Une ligne de l'historique du solde. */
export function WalletEntryRow({ entry }: { entry: WalletEntryDto }) {
  const credit = entry.amountMad > 0;
  return (
    <View style={styles.entry}>
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="smallStrong" numberOfLines={2}>
          {entryLabel(entry)}
        </T>
        <T variant="caption" color={colors.stone}>
          {formatDeparture(entry.createdAt)}
        </T>
      </View>
      <T variant="bodyStrong" color={credit ? colors.argan : colors.ink}>
        {formatSigned(entry.amountMad)}
      </T>
    </View>
  );
}

/** Carte « Mon solde » du profil conducteur. */
export function WalletCard() {
  const { data } = useWallet();
  if (!data) return null;
  return (
    <Card>
      <T variant="smallStrong" color={colors.stone}>
        Mon solde
      </T>
      <View style={styles.balanceRow}>
        <T variant="price" color={data.balanceMad < 0 ? colors.pomegranate : colors.ink} style={{ fontSize: 36, lineHeight: 40 }}>
          {formatMad(data.balanceMad)}
        </T>
        <Button label="Recharger" icon="add-circle-outline" onPress={() => router.push('/wallet/top-up')} />
      </View>
      {data.entries.slice(0, 3).map((e) => (
        <WalletEntryRow key={e.id} entry={e} />
      ))}
      <Button label="Voir tout l’historique" kind="ghost" onPress={() => router.push('/wallet/history')} />
    </Card>
  );
}

/** Solde en haut du fil des demandes : bandeau d'alerte quand il est bas, simple ligne sinon. */
export function BalanceBanner() {
  const { data } = useWallet();
  if (!data) return null;
  if (!data.low) {
    return (
      <T variant="small" color={colors.stone}>
        Solde : {formatMad(data.balanceMad)}
      </T>
    );
  }
  return (
    <Card style={{ borderColor: colors.saffron, borderWidth: 1.5 }}>
      <T variant="bodyStrong">Solde bas : {formatMad(data.balanceMad)}</T>
      <T variant="small" color={colors.stone}>
        Rechargez pour continuer à répondre aux demandes.
      </T>
      <Button label="Recharger" onPress={() => router.push('/wallet/top-up')} />
    </Card>
  );
}

const styles = StyleSheet.create({
  entry: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  balanceRow: { gap: space.md },
});
