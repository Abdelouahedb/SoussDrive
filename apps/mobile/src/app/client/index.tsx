import { Ionicons } from '@expo/vector-icons';
import {
  createRequestSchema,
  MAX_SEATS,
  type PointInput,
  type RideRequestDto,
  type VehicleType,
} from '@soussdrive/shared';
import { useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { DepartureField, Stepper, defaultDeparture } from '@/components/pickers';
import { PlaceField } from '@/components/place-field';
import { Price, PriceGauge } from '@/components/ride';
import { Button, Card, ErrorText, Field, Screen, Segmented, T } from '@/components/ui';
import { useQuote } from '@/hooks/api-hooks';
import { api, ApiError } from '@/lib/api';
import { fieldErrors } from '@/lib/form';
import { formatKm, formatMad } from '@/lib/format';
import { useAuth } from '@/providers/auth';
import { colors, radius, space } from '@/theme/tokens';

/** US3 + US4 : le client décrit son trajet, voit le prix minimum et publie sa demande. */
export default function NewRequest() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [origin, setOrigin] = useState<PointInput | null>(null);
  const [destination, setDestination] = useState<PointInput | null>(null);
  const [vehicleType, setVehicleType] = useState<VehicleType>('CAR');
  const [seats, setSeats] = useState(1);
  const [departureAt, setDepartureAt] = useState(defaultDeparture);
  /** Prix choisi par le client ; null = le prix minimum. */
  const [chosenPrice, setPrice] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Même identifiant tant que la demande n'est pas publiée : un double appui ne crée pas deux demandes.
  const [clientRequestId, setClientRequestId] = useState(() => Crypto.randomUUID());

  const quoteInput = useMemo(
    () => (origin && destination && origin.label !== destination.label ? { origin, destination, vehicleType } : null),
    [origin, destination, vehicleType],
  );
  const quote = useQuote(quoteInput);
  const min = quote.data?.minPriceMad;

  // Le prix démarre au minimum et ne descend jamais en dessous, même si le minimum change.
  const price = min === undefined ? null : Math.max(chosenPrice ?? min, min);

  const changeVehicle = (v: VehicleType) => {
    setVehicleType(v);
    setSeats((s) => Math.min(s, MAX_SEATS[v]));
  };

  const swap = () => {
    setOrigin(destination);
    setDestination(origin);
  };

  const publish = async () => {
    setFormError(null);
    const input = {
      clientRequestId,
      origin: origin ?? { label: '', lat: 0, lng: 0 },
      destination: destination ?? { label: '', lat: 0, lng: 0 },
      departureAt: departureAt.toISOString(),
      vehicleType,
      seats,
      priceMad: price ?? 0,
      note: note.trim() || undefined,
    };
    const parsed = createRequestSchema.safeParse(input);
    const errs = parsed.success ? {} : fieldErrors(parsed.error);
    if (!origin) errs['origin.label'] = 'Choisissez votre point de départ.';
    if (!destination) errs['destination.label'] = 'Choisissez votre destination.';
    if (Object.keys(errs).length) return setErrors(errs);
    setErrors({});
    setBusy(true);
    try {
      const created = await api<RideRequestDto>('/requests', { body: input });
      await qc.invalidateQueries({ queryKey: ['requests'] });
      setClientRequestId(Crypto.randomUUID());
      setOrigin(null);
      setDestination(null);
      setNote('');
      setPrice(null);
      router.push({ pathname: '/request/[id]', params: { id: created.id, published: '1' } });
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : 'La publication a échoué. Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  const firstName = user?.fullName.split(' ')[0];

  return (
    <Screen>
      <View style={{ gap: space.xs }}>
        <T variant="small" color={colors.stone}>
          Bonjour {firstName}
        </T>
        <T variant="h1">Où allez-vous ?</T>
      </View>

      <View style={{ gap: space.sm }}>
        <PlaceField
          label="Départ"
          icon="ellipse-outline"
          value={origin}
          onChange={setOrigin}
          exclude={destination?.label}
          error={errors['origin.label']}
        />
        <Pressable
          onPress={swap}
          accessibilityRole="button"
          accessibilityLabel="Inverser départ et destination"
          style={styles.swap}
          hitSlop={8}
        >
          <Ionicons name="swap-vertical" size={18} color={colors.ink} />
        </Pressable>
        <PlaceField
          label="Destination"
          icon="location"
          value={destination}
          onChange={setDestination}
          exclude={origin?.label}
          error={errors['destination.label'] ?? errors.destination}
        />
      </View>

      <Segmented
        label="Véhicule"
        value={vehicleType}
        onChange={changeVehicle}
        options={[
          { value: 'CAR', label: 'Voiture', icon: 'car-outline' },
          { value: 'MOTO', label: 'Moto', icon: 'bicycle-outline' },
        ]}
      />

      <View style={styles.row}>
        <View>
          <T variant="smallStrong">Places</T>
          <T variant="caption" color={colors.stone}>
            {vehicleType === 'MOTO' ? 'Une moto prend un seul passager' : `Jusqu’à ${MAX_SEATS.CAR} passagers`}
          </T>
        </View>
        <Stepper label="places" value={seats} onChange={setSeats} min={1} max={MAX_SEATS[vehicleType]} />
      </View>
      {errors.seats ? <ErrorText>{errors.seats}</ErrorText> : null}

      <DepartureField value={departureAt} onChange={setDepartureAt} />
      {errors.departureAt ? <ErrorText>{errors.departureAt}</ErrorText> : null}

      <Card style={styles.priceCard}>
        <T variant="smallStrong">Votre prix pour la course</T>
        {!quoteInput ? (
          <T variant="small" color={colors.stone}>
            Choisissez le départ et la destination : le prix minimum se calcule selon la distance et le prix du
            carburant.
          </T>
        ) : quote.isLoading || price === null ? (
          <T variant="small" color={colors.stone}>
            Calcul du prix minimum…
          </T>
        ) : quote.isError ? (
          <ErrorText>Le prix minimum n’a pas pu être calculé. Vérifiez votre connexion.</ErrorText>
        ) : (
          <>
            <View style={styles.priceRow}>
              <Price value={price} size="lg" />
              <Stepper
                label="le prix"
                value={price}
                onChange={setPrice}
                min={min ?? 0}
                max={(min ?? 0) * 5}
                step={5}
                format={(v) => `${v} MAD`}
                hideValue
              />
            </View>
            <PriceGauge price={price} min={min ?? 0} />
            <T variant="caption" color={colors.stone}>
              {formatKm(quote.data!.distanceKm)}
              {quote.data!.distanceSource === 'estimate' ? ' (distance estimée)' : ''} : {String(quote.data!.litres).replace(".", ",")} L de
              carburant à {formatMad(quote.data!.fuelPriceMad)} le litre, soit {formatMad(quote.data!.fuelCostMad)}.
              Proposer plus attire les conducteurs plus vite.
            </T>
          </>
        )}
        {errors.priceMad ? <ErrorText>{errors.priceMad}</ErrorText> : null}
      </Card>

      <Field
        label="Message pour le conducteur (facultatif)"
        value={note}
        onChangeText={setNote}
        placeholder="Point de rendez-vous, bagages…"
        multiline
        maxLength={280}
        style={{ minHeight: 80, paddingTop: space.md, textAlignVertical: 'top' }}
      />

      {formError ? <ErrorText>{formError}</ErrorText> : null}
      <Button label="Publier ma demande" icon="paper-plane" onPress={publish} loading={busy} disabled={!min} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  swap: {
    position: 'absolute',
    right: 52,
    top: 46,
    zIndex: 2,
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  priceCard: { borderColor: colors.saffron, borderWidth: 1.5 },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
