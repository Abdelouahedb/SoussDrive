import { adjustWalletSchema } from '@soussdrive/shared';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Button, Card, EmptyState, ErrorText, Field, Loading, Screen, Segmented, SectionTitle, T } from '@/components/ui';
import { WalletEntryRow } from '@/components/wallet';
import { useAdjustWallet, useAdminWallet } from '@/hooks/api-hooks';
import { ApiError } from '@/lib/api';
import { fieldErrors } from '@/lib/form';
import { formatMad, formatPhone } from '@/lib/format';
import { colors } from '@/theme/tokens';

type Direction = 'credit' | 'debit';

/** Solde d'un conducteur vu par l'admin : crédit ou débit manuel avec un motif, puis historique. */
export default function DriverWallet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, isLoading, isError, error, refetch, isRefetching } = useAdminWallet(id);
  const adjust = useAdjustWallet(id);
  const [direction, setDirection] = useState<Direction>('credit');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (isLoading) return <Loading />;
  if (isError || !data) {
    return (
      <Screen edges={[]}>
        <ErrorText>{(error as Error)?.message ?? 'Le solde est introuvable.'}</ErrorText>
      </Screen>
    );
  }

  const typed = Number(amount.trim().replace(',', '.'));
  const verb = direction === 'credit' ? 'Créditer' : 'Débiter';
  const buttonLabel = Number.isFinite(typed) && typed > 0 ? `${verb} ${formatMad(typed)}` : verb;

  const submit = async () => {
    setDone(false);
    setApiError(null);
    if (!Number.isFinite(typed) || typed <= 0) return setErrors({ amountMad: 'Saisissez un montant positif.' });
    const parsed = adjustWalletSchema.safeParse({ amountMad: direction === 'credit' ? typed : -typed, note: note.trim() });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    try {
      await adjust.mutateAsync(parsed.data);
      setAmount('');
      setNote('');
      setDone(true);
    } catch (e) {
      setApiError(e instanceof ApiError ? e.message : 'Le solde n’a pas été mis à jour. Réessayez.');
    }
  };

  return (
    <Screen edges={[]} refreshing={isRefetching} onRefresh={refetch}>
      <Card>
        <T variant="h2">{data.driver.fullName}</T>
        <T variant="small" color={colors.stone}>
          {formatPhone(data.driver.phone)}
        </T>
        <T variant="smallStrong" color={colors.stone}>
          Solde actuel
        </T>
        <T variant="price" color={data.balanceMad < 0 ? colors.pomegranate : colors.ink} style={{ fontSize: 36, lineHeight: 40 }}>
          {formatMad(data.balanceMad)}
        </T>
      </Card>

      <Card>
        <T variant="bodyStrong">Ajuster le solde</T>
        <Segmented
          label="Opération"
          value={direction}
          onChange={(v) => {
            setDone(false);
            setDirection(v);
          }}
          options={[
            { value: 'credit', label: 'Créditer' },
            { value: 'debit', label: 'Débiter' },
          ]}
        />
        <Field
          label="Montant (MAD)"
          value={amount}
          onChangeText={(v) => {
            setDone(false);
            setAmount(v);
          }}
          keyboardType="decimal-pad"
          placeholder="100"
          error={errors.amountMad}
        />
        <Field
          label="Motif"
          value={note}
          onChangeText={(v) => {
            setDone(false);
            setNote(v);
          }}
          placeholder="Espèces reçues à l’agence"
          error={errors.note}
        />
        {apiError ? <ErrorText>{apiError}</ErrorText> : null}
        {done ? (
          <T variant="smallStrong" color={colors.argan}>
            Solde mis à jour.
          </T>
        ) : null}
        <Button label={buttonLabel} onPress={submit} loading={adjust.isPending} />
      </Card>

      <SectionTitle>Historique</SectionTitle>
      {data.entries.length === 0 ? (
        <EmptyState icon="wallet-outline" title="Aucun mouvement" body="Les recharges, commissions et ajustements apparaîtront ici." />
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
