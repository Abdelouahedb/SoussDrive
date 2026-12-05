import { Ionicons } from '@expo/vector-icons';
import { TOPUP_MAX_MAD, TOPUP_MIN_MAD, TOPUP_PRESETS_MAD, topUpSchema } from '@soussdrive/shared';
import * as Crypto from 'expo-crypto';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Button, Card, ErrorText, Field, Screen, T } from '@/components/ui';
import { useTopUp } from '@/hooks/api-hooks';
import { ApiError } from '@/lib/api';
import { formatMad } from '@/lib/format';
import { colors, radius, space } from '@/theme/tokens';

type Step = 'amount' | 'payment' | 'processing' | 'success';
type AmountChoice = number | 'other';

const PROCESSING_MS = 1500;

/** Recharge simulée du solde : aucun paiement réel, aucune donnée bancaire. */
export default function TopUp() {
  // Créée une seule fois à l'ouverture et réutilisée à chaque essai : un nouvel essai ne peut jamais créditer deux fois.
  const [idempotencyKey] = useState(() => Crypto.randomUUID());
  const topUp = useTopUp();
  const [step, setStep] = useState<Step>('amount');
  const [choice, setChoice] = useState<AmountChoice>(TOPUP_PRESETS_MAD[1]);
  const [custom, setCustom] = useState('');
  const [amountError, setAmountError] = useState<string | null>(null);
  const [payError, setPayError] = useState<string | null>(null);
  const [amountMad, setAmountMad] = useState(0);
  const [newBalance, setNewBalance] = useState(0);

  const proceed = () => {
    const amount = choice === 'other' ? Number(custom.trim().replace(',', '.')) : choice;
    if (!Number.isFinite(amount)) {
      setAmountError('Entrez un montant en dirhams.');
      return;
    }
    const parsed = topUpSchema.safeParse({ amountMad: amount, idempotencyKey });
    if (!parsed.success) {
      setAmountError(parsed.error.issues.find((i) => i.path[0] === 'amountMad')?.message ?? 'Montant invalide.');
      return;
    }
    setAmountError(null);
    setAmountMad(parsed.data.amountMad);
    setPayError(null);
    setStep('payment');
  };

  const pay = async () => {
    setPayError(null);
    setStep('processing');
    try {
      await new Promise((resolve) => setTimeout(resolve, PROCESSING_MS));
      const wallet = await topUp.mutateAsync({ amountMad, idempotencyKey });
      setNewBalance(wallet.balanceMad);
      setStep('success');
    } catch (e) {
      setPayError(e instanceof ApiError ? e.message : 'La recharge a échoué. Réessayez.');
      setStep('payment');
    }
  };

  return (
    <Screen edges={[]}>
      {step === 'amount' ? (
        <>
          <T variant="h2">Combien voulez-vous ajouter ?</T>
          <View style={styles.choices}>
            {TOPUP_PRESETS_MAD.map((p) => (
              <Choice key={p} label={`${p} MAD`} active={choice === p} onPress={() => setChoice(p)} />
            ))}
            <Choice label="Autre montant" active={choice === 'other'} onPress={() => setChoice('other')} />
          </View>
          {choice === 'other' ? (
            <Field
              label="Montant (MAD)"
              value={custom}
              onChangeText={setCustom}
              keyboardType="number-pad"
              placeholder="150"
              hint={`Entre ${TOPUP_MIN_MAD} et ${TOPUP_MAX_MAD.toLocaleString('fr-FR')} MAD.`}
            />
          ) : null}
          {amountError ? <ErrorText>{amountError}</ErrorText> : null}
          <Button label="Continuer" onPress={proceed} />
        </>
      ) : null}

      {step === 'payment' || step === 'processing' ? (
        <>
          <Card style={{ backgroundColor: colors.saffronSoft, borderColor: colors.saffronSoft }}>
            <T variant="smallStrong">Mode démo : aucun argent n’est débité.</T>
          </Card>
          <Card style={styles.method}>
            <Ionicons name="card-outline" size={28} color={colors.ink} />
            <View style={{ flex: 1 }}>
              <T variant="bodyStrong">Carte bancaire</T>
              <T variant="small" color={colors.stone}>
                Paiement simulé
              </T>
            </View>
          </Card>
          {payError ? <ErrorText>{payError}</ErrorText> : null}
          {step === 'processing' ? (
            <View style={styles.processing} accessibilityRole="progressbar" accessibilityLabel="Traitement…">
              <ActivityIndicator color={colors.ink} />
              <T variant="bodyStrong">Traitement…</T>
            </View>
          ) : (
            <Button label={`Payer ${formatMad(amountMad)}`} onPress={pay} />
          )}
        </>
      ) : null}

      {step === 'success' ? (
        <Card style={{ alignItems: 'center' }}>
          <Ionicons name="checkmark-circle" size={48} color={colors.argan} />
          <T variant="h2" color={colors.argan} style={{ textAlign: 'center' }}>
            Solde rechargé : +{formatMad(amountMad)}
          </T>
          <T variant="body" color={colors.stone}>
            Nouveau solde : {formatMad(newBalance)}
          </T>
          <Button label="Terminé" style={{ alignSelf: 'stretch' }} onPress={() => router.back()} />
        </Card>
      ) : null}
    </Screen>
  );
}

function Choice({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: active }}
      onPress={onPress}
      style={[styles.choice, active && styles.choiceActive]}
    >
      <T variant="bodyStrong" color={active ? colors.white : colors.ink}>
        {label}
      </T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  choice: {
    minHeight: 52,
    minWidth: '47%',
    flexGrow: 1,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  choiceActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  processing: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  method: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
