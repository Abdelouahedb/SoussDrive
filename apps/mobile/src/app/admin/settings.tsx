import { computeMinPrice, pricingSettingsSchema, type PricingSettings } from '@soussdrive/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button, Card, ErrorText, Field, Loading, Pill, Screen, SectionTitle, T } from '@/components/ui';
import { useAdminCommissions, useAdminWallets } from '@/hooks/api-hooks';
import { api, ApiError } from '@/lib/api';
import { formatDeparture, formatMad } from '@/lib/format';
import { colors, space } from '@/theme/tokens';

const FIELDS: { key: keyof PricingSettings; label: string; hint: string; percent?: boolean }[] = [
  { key: 'dieselPriceMad', label: 'Prix du gasoil (MAD / L)', hint: 'Utilisé pour les voitures.' },
  { key: 'gasolinePriceMad', label: 'Prix de l’essence (MAD / L)', hint: 'Utilisé pour les motos.' },
  { key: 'carConsumptionL100', label: 'Consommation voiture (L / 100 km)', hint: 'Moyenne retenue pour le calcul.' },
  { key: 'motoConsumptionL100', label: 'Consommation moto (L / 100 km)', hint: 'Moyenne retenue pour le calcul.' },
  { key: 'driverMarginFactor', label: 'Coefficient conducteur', hint: '1,3 = coût du carburant + 30 % pour le conducteur.' },
  { key: 'carBaseFareMad', label: 'Prix plancher voiture (MAD)', hint: 'Aucune course en voiture en dessous.' },
  { key: 'motoBaseFareMad', label: 'Prix plancher moto (MAD)', hint: 'Aucune course en moto en dessous.' },
  { key: 'commissionRate', label: 'Commission SoussDrive (%)', hint: 'Prélevée sur chaque course confirmée.', percent: true },
];

/** Valeurs affichées dans le formulaire (virgule décimale, commission en pourcentage). */
function toForm(s: PricingSettings | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!s) return out;
  for (const f of FIELDS) {
    const v = s[f.key];
    out[f.key] = String(f.percent ? Math.round(v * 1000) / 10 : v).replace('.', ',');
  }
  return out;
}

/** Tarifs : le prix du carburant change souvent au Maroc, l'admin le met à jour ici. */
export default function AdminSettings() {
  const qc = useQueryClient();
  const current = useQuery({ queryKey: ['admin', 'settings'], queryFn: () => api<PricingSettings>('/admin/settings') });
  const commissions = useAdminCommissions();
  // Solde de chaque conducteur, les plus endettés en premier (ordre du serveur).
  const wallets = useAdminWallets();
  /** Valeurs saisies ; null tant que l'admin n'a rien modifié (on affiche alors les valeurs enregistrées). */
  const [edited, setForm] = useState<Record<string, string> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const form = edited ?? toForm(current.data);

  const parsed = (() => {
    const out: Record<string, number> = {};
    for (const f of FIELDS) {
      const n = Number((form[f.key] ?? '').replace(',', '.'));
      out[f.key] = f.percent ? n / 100 : n;
    }
    return pricingSettingsSchema.safeParse(out);
  })();

  const save = async () => {
    setSaved(false);
    setError(null);
    if (!parsed.success) return setError('Vérifiez les valeurs : elles doivent être des nombres positifs.');
    setBusy(true);
    try {
      await api('/admin/settings', { method: 'PUT', body: parsed.data });
      await qc.invalidateQueries({ queryKey: ['admin', 'settings'] });
      await qc.invalidateQueries({ queryKey: ['pricing-settings'] });
      setSaved(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'L’enregistrement a échoué.');
    } finally {
      setBusy(false);
    }
  };

  if (current.isLoading) return <Loading />;
  const preview = parsed.success ? computeMinPrice(100, 'CAR', parsed.data).minPriceMad : null;

  return (
    <Screen>
      <T variant="h1">Tarifs</T>
      <Card style={{ backgroundColor: colors.saffronSoft, borderColor: colors.saffronSoft }}>
        <T variant="small">
          {preview !== null
            ? `Avec ces valeurs, 100 km en voiture coûtent au minimum ${preview} MAD.`
            : 'Complétez les valeurs pour voir l’effet sur le prix minimum.'}
        </T>
      </Card>
      {FIELDS.map((f) => (
        <Field
          key={f.key}
          label={f.label}
          hint={f.hint}
          value={form[f.key] ?? ''}
          onChangeText={(v) => {
            setSaved(false);
            setForm({ ...form, [f.key]: v });
          }}
          keyboardType="decimal-pad"
        />
      ))}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {saved ? (
        <T variant="smallStrong" color={colors.argan}>
          Tarifs enregistrés. Ils s’appliquent aux nouvelles demandes.
        </T>
      ) : null}
      <Button label="Enregistrer les tarifs" onPress={save} loading={busy} />

      {wallets.data?.length ? (
        <>
          <SectionTitle>Soldes des conducteurs</SectionTitle>
          <Card style={{ gap: space.xs }}>
            {wallets.data.map((w) => (
              <Pressable
                key={w.driver.id}
                accessibilityRole="button"
                accessibilityLabel={`Solde de ${w.driver.fullName}`}
                onPress={() => router.push({ pathname: '/driver-wallet/[id]', params: { id: w.driver.id } })}
                style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm, minHeight: 44 }}
              >
                <T variant="small" style={{ flexShrink: 1 }}>
                  {w.driver.fullName}
                </T>
                <T variant="smallStrong" color={w.balanceMad < 0 ? colors.pomegranate : colors.ink}>
                  {formatMad(w.balanceMad)}
                </T>
              </Pressable>
            ))}
          </Card>
        </>
      ) : null}

      <SectionTitle>Commissions</SectionTitle>
      {commissions.data?.length === 0 ? (
        <T variant="small" color={colors.stone}>
          Les commissions apparaissent ici à chaque course confirmée.
        </T>
      ) : null}
      {commissions.data?.map((c) => (
        <Card key={c.id}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm }}>
            <View style={{ flexShrink: 1 }}>
              <T variant="bodyStrong">{formatMad(c.amountMad)}</T>
              <T variant="small" color={colors.stone}>
                {c.driver.fullName}
              </T>
              <T variant="caption" color={colors.stone}>
                {c.ride.origin} → {c.ride.destination}, {formatDeparture(c.ride.departureAt)}, course à {formatMad(c.ride.priceMad)}
              </T>
            </View>
            <Pill tone="argan" label="Prélevée sur le solde" />
          </View>
        </Card>
      ))}
    </Screen>
  );
}
