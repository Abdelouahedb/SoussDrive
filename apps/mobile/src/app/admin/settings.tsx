import { computeMinPrice, pricingSettingsSchema, type PricingSettings } from '@soussdrive/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, ErrorText, Field, Loading, Pill, Screen, SectionTitle, T } from '@/components/ui';
import { useAdminCommissions } from '@/hooks/api-hooks';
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
  // Total dû par conducteur : ce que l'admin doit réclamer à chacun.
  const dueByDriver = Object.values(
    (commissions.data ?? [])
      .filter((c) => c.status === 'DUE')
      .reduce<Record<string, { name: string; total: number; count: number }>>((acc, c) => {
        const d = (acc[c.driver.id] ??= { name: c.driver.fullName, total: 0, count: 0 });
        d.total += c.amountMad;
        d.count += 1;
        return acc;
      }, {}),
  ).sort((a, b) => b.total - a.total);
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

  const markPaid = async (id: string) => {
    try {
      await api(`/admin/commissions/${id}/paid`, { method: 'POST' });
      await qc.invalidateQueries({ queryKey: ['admin'] });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'La commission n’a pas été mise à jour.');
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

      <SectionTitle>Commissions</SectionTitle>
      {commissions.data?.length === 0 ? (
        <T variant="small" color={colors.stone}>
          Les commissions apparaissent ici à chaque course confirmée.
        </T>
      ) : null}
      {dueByDriver.length ? (
        <Card style={{ gap: space.xs }}>
          <T variant="smallStrong">À encaisser par conducteur</T>
          {dueByDriver.map((d) => (
            <View key={d.name} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <T variant="small">
                {d.name} ({d.count})
              </T>
              <T variant="smallStrong">{formatMad(Math.round(d.total * 100) / 100)}</T>
            </View>
          ))}
        </Card>
      ) : null}
      {commissions.data?.map((c) => (
        <Card key={c.id} style={{ gap: space.sm }}>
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
            <Pill tone={c.status === 'PAID' ? 'argan' : 'saffron'} label={c.status === 'PAID' ? 'Encaissée' : 'À encaisser'} />
          </View>
          {c.status === 'DUE' ? <Button label="Marquer comme encaissée" kind="ghost" onPress={() => markPaid(c.id)} /> : null}
        </Card>
      ))}
    </Screen>
  );
}
