import type { OfferDto, RideRequestDto } from '@soussdrive/shared';
import { canStartRide, excursionStep, fromCentimes, requiredBalanceCentimes, startAllowedFrom, vehicleTypeLabel } from '@soussdrive/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Stepper } from '@/components/pickers';
import { PersonRow, Price, RideProgress, roundTripText, RouteLine, StatusPill } from '@/components/ride';
import { RideMap } from '@/components/ride-map';
import { Button, Card, ErrorText, Loading, Pill, Screen, SectionTitle, T } from '@/components/ui';
import { useOffers, usePricingSettings, useRequest, useRequestAction } from '@/hooks/api-hooks';
import { api, ApiError } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { formatDeparture, formatKm, formatMad, formatPhone, formatTime, plural } from '@/lib/format';
import { useAuth } from '@/providers/auth';
import { colors, space } from '@/theme/tokens';

export default function RequestDetail() {
  const { id, published } = useLocalSearchParams<{ id: string; published?: string }>();
  const { user } = useAuth();
  const { data: r, isLoading, isError, error, refetch, isRefetching } = useRequest(id);

  if (isLoading) return <Loading />;
  if (isError || !r) {
    return (
      <Screen edges={[]}>
        <ErrorText>{(error as Error)?.message ?? 'Cette demande est introuvable.'}</ErrorText>
      </Screen>
    );
  }

  const isClient = r.client.id === user?.id;
  const shownPrice = r.finalPriceMad ?? r.priceMad;

  return (
    <Screen edges={[]} refreshing={isRefetching} onRefresh={refetch}>
      {published && r.status === 'OPEN' ? (
        <Card style={{ backgroundColor: colors.arganSoft, borderColor: colors.arganSoft }}>
          <T variant="bodyStrong" color={colors.argan}>
            Demande publiée
          </T>
          <T variant="small" color={colors.argan}>
            Les conducteurs disponibles la voient maintenant. Vous recevrez leurs offres sur cet écran.
          </T>
        </Card>
      ) : null}

      <Card>
        <View style={styles.head}>
          <T variant="smallStrong" color={colors.stone} style={{ flexShrink: 0, maxWidth: '100%' }}>
            {formatDeparture(r.departureAt)}
          </T>
          <StatusPill status={r.status} />
        </View>
        <RouteLine from={r.origin.label} to={r.destination.label} />
        <T variant="small" color={colors.stone}>
          {vehicleTypeLabel[r.vehicleType]}, {plural(r.seats, 'place', 'places')}, {formatKm(r.distanceKm)}
        </T>
        {roundTripText(r) ? (
          <T variant="smallStrong">{roundTripText(r)}</T>
        ) : null}
        <View style={[styles.between, styles.priceBox]}>
          <View>
            <T variant="caption" color={colors.stone}>
              {r.finalPriceMad ? 'Prix convenu' : isClient ? 'Votre prix' : 'Prix proposé par le client'}
            </T>
            <Price value={shownPrice} size="md" />
          </View>
          <T variant="caption" color={colors.stone} style={{ textAlign: 'right' }}>
            Prix minimum{'\n'}
            {r.minPriceMad} MAD
          </T>
        </View>
        {r.note ? (
          <View style={styles.note}>
            <T variant="caption" color={colors.stone}>
              Message du client
            </T>
            <T variant="small">{r.note}</T>
          </View>
        ) : null}
      </Card>

      {r.status === 'EXPIRED' ? (
        <Card>
          <T variant="bodyStrong">Demande expirée</T>
          <T variant="small" color={colors.stone}>
            L’heure de départ est passée sans que la course ait lieu. Elle a été retirée automatiquement.
          </T>
        </Card>
      ) : null}

      {r.status !== 'CANCELLED' && r.status !== 'EXPIRED' ? <RideMap r={r} viewerId={user?.id} /> : null}

      {isClient ? <ClientActions r={r} /> : <DriverActions r={r} />}

      {r.status !== 'CANCELLED' && r.status !== 'EXPIRED' ? (
        <>
          <SectionTitle>Suivi</SectionTitle>
          <RideProgress status={r.status} />
        </>
      ) : null}
    </Screen>
  );
}

/** Appeler, envoyer un SMS ou ouvrir la messagerie, une fois la course confirmée des deux côtés. */
function ContactBar({ r }: { r: RideRequestDto }) {
  if (!r.counterpartPhone) return null;
  return (
    <View style={{ gap: space.sm }}>
      <Button
        label={`Appeler le ${formatPhone(r.counterpartPhone)}`}
        icon="call"
        kind="secondary"
        onPress={() => Linking.openURL(`tel:${r.counterpartPhone}`)}
      />
      <View style={styles.contact}>
        <Button label="SMS" icon="chatbox-ellipses" kind="ghost" style={styles.half} onPress={() => Linking.openURL(`sms:${r.counterpartPhone}`)} />
        <Button label="Messages" icon="chatbubbles" kind="ghost" style={styles.half} onPress={() => router.push(`/chat/${r.id}`)} />
      </View>
    </View>
  );
}

function ActionError({ error }: { error: unknown }) {
  if (!error) return null;
  return <ErrorText>{error instanceof ApiError ? error.message : 'L’action a échoué. Réessayez.'}</ErrorText>;
}

/* ───────────────────────── Vue client ───────────────────────── */

function ClientActions({ r }: { r: RideRequestDto }) {
  const offers = useOffers(r.id, r.status === 'OPEN');
  const cancel = useRequestAction(() => api(`/requests/${r.id}/cancel`, { method: 'POST' }), r.id);
  const confirm = useRequestAction(() => api(`/requests/${r.id}/confirm`, { method: 'POST' }), r.id);
  const confirmStart = useRequestAction(() => api(`/requests/${r.id}/confirm-start`, { method: 'POST' }), r.id);
  const step = excursionStep(r);

  const askCancel = async () => {
    const ok = await confirmAction(
      'Annuler la demande ?',
      r.driver ? `${r.driver.fullName} sera prévenu que la course est annulée.` : 'Les offres reçues seront fermées.',
      'Annuler la demande',
    );
    if (ok) cancel.mutate();
  };

  return (
    <>
      {r.status === 'OPEN' ? (
        <>
          <SectionTitle aside={offers.data?.length ? <Pill tone="ink" label={String(offers.data.length)} /> : null}>
            Offres des conducteurs
          </SectionTitle>
          {offers.isLoading ? <Loading /> : null}
          {offers.data?.length === 0 ? (
            <T variant="small" color={colors.stone}>
              Aucun conducteur n’a encore répondu. Cette page se met à jour dès qu’une offre arrive.
            </T>
          ) : null}
          {offers.data?.map((o) => <OfferCard key={o.id} offer={o} askedPrice={r.priceMad} requestId={r.id} />)}
        </>
      ) : null}

      {r.driver && r.status !== 'CANCELLED' ? (
        <Card>
          <T variant="smallStrong" color={colors.stone}>
            Votre conducteur
          </T>
          <PersonRow person={r.driver} />
          <ContactBar r={r} />
        </Card>
      ) : null}

      {r.status === 'IN_PROGRESS' && !r.startConfirmedAt ? (
        <Card style={{ borderColor: colors.saffron, borderWidth: 1.5 }}>
          <T variant="bodyStrong">Êtes-vous à bord ?</T>
          <T variant="small" color={colors.stone}>
            Le conducteur a démarré la course. Confirmez le départ de votre côté.
          </T>
          <Button
            label="Confirmer le départ"
            kind="success"
            icon="checkmark-circle"
            onPress={() => confirmStart.mutate()}
            loading={confirmStart.isPending}
          />
          <ActionError error={confirmStart.error} />
        </Card>
      ) : null}

      {step ? (
        <Card>
          <T variant="bodyStrong">
            {step === 'outbound'
              ? `En route vers ${r.destination.label}`
              : step === 'atSpot'
                ? `Sur place, retour prévu à ${r.returnAt ? formatTime(r.returnAt) : ''}`
                : 'Sur le retour'}
          </T>
        </Card>
      ) : null}

      {r.status === 'COMPLETED' ? (
        <Card style={{ borderColor: colors.saffron, borderWidth: 1.5 }}>
          <T variant="bodyStrong">Êtes-vous bien arrivé ?</T>
          <T variant="small" color={colors.stone}>
            Le conducteur a indiqué la fin de la course. Confirmez pour clôturer et pouvoir le noter.
          </T>
          <Button label="Confirmer l’arrivée" kind="success" icon="checkmark-circle" onPress={() => confirm.mutate()} loading={confirm.isPending} />
          <ActionError error={confirm.error} />
        </Card>
      ) : null}

      {r.status === 'CONFIRMED' && r.driver && !r.reviewedByMe ? (
        <Button label={`Noter ${r.driver.fullName.split(' ')[0]}`} icon="star" onPress={() => router.push(`/review/${r.id}`)} />
      ) : null}

      {r.status === 'OPEN' || r.status === 'MATCHED' ? (
        <>
          <Button label="Annuler la demande" kind="danger" onPress={askCancel} loading={cancel.isPending} />
          <ActionError error={cancel.error} />
        </>
      ) : null}
    </>
  );
}

function OfferCard({ offer, askedPrice, requestId }: { offer: OfferDto; askedPrice: number; requestId: string }) {
  const accept = useRequestAction(() => api(`/offers/${offer.id}/accept`, { method: 'POST' }), requestId);
  const decline = useRequestAction(() => api(`/offers/${offer.id}/decline`, { method: 'POST' }), requestId);
  const diff = offer.priceMad - askedPrice;
  // Une offre plus chère que le prix demandé se confirme : c'est un engagement à payer plus.
  const askAccept = async () => {
    if (diff > 0) {
      const ok = await confirmAction(
        `Accepter ${offer.priceMad} MAD ?`,
        `${offer.driver.fullName.split(' ')[0]} propose ${diff} MAD de plus que votre prix (${askedPrice} MAD). Les autres offres seront refusées.`,
        `Accepter ${offer.priceMad} MAD`,
      );
      if (!ok) return;
    }
    accept.mutate();
  };

  return (
    <Card>
      <PersonRow person={offer.driver} />
      <View style={styles.between}>
        <Price value={offer.priceMad} size="sm" />
        <Pill tone={diff > 0 ? 'saffron' : 'argan'} label={diff > 0 ? `+${diff} MAD sur votre prix` : 'Accepte votre prix'} />
      </View>
      {offer.message ? (
        <T variant="small" color={colors.stone}>
          « {offer.message} »
        </T>
      ) : null}
      {/* Le conducteur a pris entre-temps une course à la même heure : l'offre ne peut pas être acceptée. */}
      {offer.driverUnavailable ? <Pill tone="danger" label="Conducteur indisponible à cette heure-là" /> : null}
      <View style={styles.contact}>
        <Button label="Refuser" kind="ghost" style={{ flex: 1 }} onPress={() => decline.mutate()} loading={decline.isPending} disabled={accept.isPending} />
        <Button
          label="Accepter"
          style={{ flex: 1.4 }}
          onPress={askAccept}
          loading={accept.isPending}
          disabled={decline.isPending || offer.driverUnavailable}
        />
      </View>
      <ActionError error={accept.error ?? decline.error} />
    </Card>
  );
}

/* ───────────────────────── Vue conducteur ───────────────────────── */

function DriverActions({ r }: { r: RideRequestDto }) {
  const { user } = useAuth();
  const isMine = r.driver?.id === user?.id;
  const myOffer = r.myOffer;
  const pending = myOffer?.status === 'PENDING';
  const canOffer = r.status === 'OPEN' && (!myOffer || myOffer.status !== 'ACCEPTED');
  const verified = user?.licenseStatus === 'APPROVED';
  /** Prix en cours de saisie ; tant qu'il n'est pas modifié, on montre l'offre existante ou le prix du client. */
  const [draft, setPrice] = useState<number | null>(null);
  const liveOfferPrice = myOffer && (myOffer.status === 'PENDING' || myOffer.status === 'DECLINED') ? myOffer.priceMad : r.priceMad;
  const price = Math.max(draft ?? liveOfferPrice, r.priceMad);
  const [composing, setComposing] = useState(false);
  const settings = usePricingSettings();

  const submit = useRequestAction(
    (p: number) => api(`/requests/${r.id}/offers`, { body: { priceMad: p } }),
    r.id,
  );
  const sendOffer = (p: number) => submit.mutate(p, { onSuccess: () => setPrice(null) });
  const withdraw = useRequestAction(() => api(`/offers/${myOffer?.id}/withdraw`, { method: 'POST' }), r.id);
  const dismiss = useRequestAction(() => api(`/requests/${r.id}/dismiss`, { method: 'POST' }), r.id);
  const start = useRequestAction(() => api(`/requests/${r.id}/start`, { method: 'POST' }), r.id);
  const complete = useRequestAction(() => api(`/requests/${r.id}/complete`, { method: 'POST' }), r.id);
  const arrive = useRequestAction(() => api(`/requests/${r.id}/arrive`, { method: 'POST' }), r.id);
  const startReturn = useRequestAction(() => api(`/requests/${r.id}/return`, { method: 'POST' }), r.id);
  const step = excursionStep(r);
  const release = useRequestAction(() => api(`/requests/${r.id}/release`, { method: 'POST' }), r.id);

  const askDismiss = async () => {
    if (await confirmAction('Refuser cette demande ?', 'Elle n’apparaîtra plus dans votre liste.', 'Refuser')) {
      dismiss.mutate(undefined, { onSuccess: () => router.back() });
    }
  };
  const askEndHere = async () => {
    const ok = await confirmAction(
      'Terminer la course ici ?',
      `${r.client.fullName} ne rentre pas avec vous. Le prix convenu reste le même.`,
      'Terminer ici',
    );
    if (ok) complete.mutate();
  };
  const askRelease = async () => {
    const ok = await confirmAction(
      'Vous désister ?',
      `${r.client.fullName} sera prévenu et sa demande redeviendra visible pour les autres conducteurs.`,
      'Me désister',
    );
    if (ok) release.mutate();
  };

  return (
    <>
      <Card>
        <T variant="smallStrong" color={colors.stone}>
          Client
        </T>
        <PersonRow person={r.client} />
        {isMine ? <ContactBar r={r} /> : null}
      </Card>

      {canOffer && !verified ? (
        <T variant="small" color={colors.stone}>
          Votre permis doit être vérifié avant de pouvoir répondre à cette demande.
        </T>
      ) : null}

      {canOffer && verified ? (
        <Card style={{ borderColor: colors.saffron, borderWidth: 1.5 }}>
          {pending ? (
            <>
              <T variant="bodyStrong">Votre offre : {myOffer!.priceMad} MAD</T>
              <T variant="small" color={colors.stone}>
                En attente de la réponse du client. Vous pouvez augmenter votre prix ou retirer l’offre.
              </T>
            </>
          ) : myOffer?.status === 'DECLINED' ? (
            <T variant="small" color={colors.pomegranate}>
              Le client a refusé votre offre à {myOffer.priceMad} MAD. Vous pouvez proposer un autre prix.
            </T>
          ) : (
            <T variant="small" color={colors.stone}>
              Acceptez le prix du client ou proposez un prix plus élevé. Vous ne pouvez pas descendre sous{' '}
              {r.priceMad} MAD.
            </T>
          )}

          {settings.data ? (
            <T variant="small" color={colors.stone}>
              Commission SoussDrive : {formatMad(fromCentimes(requiredBalanceCentimes(price, settings.data.commissionRate)))}, prélevée
              sur votre solde après la course.
            </T>
          ) : null}

          {composing || pending || myOffer?.status === 'DECLINED' ? (
            <>
              <View style={styles.between}>
                <Price value={price} size="md" />
                {/* Une offre en attente ne peut qu'augmenter (le serveur le vérifie aussi). */}
                <Stepper
                  label="votre prix"
                  value={price}
                  onChange={setPrice}
                  min={pending ? myOffer!.priceMad : r.priceMad}
                  max={r.priceMad * 3}
                  step={1}
                  hideValue
                />
              </View>
              <Button
                label={pending ? `Augmenter à ${price} MAD` : `Proposer ${price} MAD`}
                onPress={() => sendOffer(price)}
                loading={submit.isPending}
                disabled={pending && price <= myOffer!.priceMad}
              />
            </>
          ) : (
            <>
              <Button label={`Accepter à ${r.priceMad} MAD`} onPress={() => sendOffer(r.priceMad)} loading={submit.isPending} />
              <Button label="Proposer un autre prix" kind="ghost" onPress={() => setComposing(true)} />
            </>
          )}
          {pending ? (
            <Button label="Retirer mon offre" kind="ghost" onPress={() => withdraw.mutate()} loading={withdraw.isPending} />
          ) : (
            <Button label="Refuser cette demande" kind="danger" onPress={askDismiss} loading={dismiss.isPending} />
          )}
          <ActionError error={submit.error ?? withdraw.error ?? dismiss.error} />
          {submit.error instanceof ApiError && submit.error.code === 'INSUFFICIENT_BALANCE' ? (
            <Button label="Recharger" icon="add-circle-outline" onPress={() => { submit.reset(); router.push('/wallet/top-up'); }} />
          ) : null}
        </Card>
      ) : null}

      {isMine && r.status === 'MATCHED' ? (
        <Card>
          <T variant="bodyStrong">Course confirmée par le client</T>
          <T variant="small" color={colors.stone}>
            Organisez le rendez-vous par téléphone ou par message. Une fois le client à bord, démarrez la course.
          </T>
          {canStartRide(r.departureAt) ? (
            <Button label="Démarrer la course" kind="secondary" icon="play" onPress={() => start.mutate()} loading={start.isPending} />
          ) : (
            <>
              <Button label="Démarrer la course" kind="secondary" icon="play" disabled />
              <T variant="caption" color={colors.stone} style={{ textAlign: 'center' }}>
                Vous pourrez démarrer à partir de {formatTime(startAllowedFrom(r.departureAt))}, 1 h avant le départ.
              </T>
            </>
          )}
          <Button label="Me désister" kind="danger" onPress={askRelease} loading={release.isPending} />
          <ActionError error={start.error ?? release.error} />
        </Card>
      ) : null}

      {isMine && r.status === 'IN_PROGRESS' ? (
        <Pill
          tone={r.startConfirmedAt ? 'argan' : 'saffron'}
          label={r.startConfirmedAt ? 'Départ confirmé par le client' : 'Départ pas encore confirmé par le client'}
        />
      ) : null}

      {isMine && r.status === 'IN_PROGRESS' && step === 'outbound' ? (
        <Card>
          <T variant="bodyStrong">Course en cours</T>
          <T variant="small" color={colors.stone}>
            En route vers {r.destination.label}. Une fois sur place, indiquez votre arrivée.
          </T>
          <Button label="Arrivé sur place" kind="secondary" icon="location" onPress={() => arrive.mutate()} loading={arrive.isPending} />
          <ActionError error={arrive.error} />
        </Card>
      ) : null}

      {isMine && r.status === 'IN_PROGRESS' && step === 'atSpot' ? (
        <Card>
          <T variant="bodyStrong">Retour prévu à {r.returnAt ? formatTime(r.returnAt) : ''}</T>
          <Button label="Repartir avec le client" kind="secondary" icon="play" onPress={() => startReturn.mutate()} loading={startReturn.isPending} />
          <Pressable onPress={askEndHere} accessibilityRole="button" disabled={complete.isPending} hitSlop={8}>
            <T variant="small" color={colors.stone} style={{ textAlign: 'center', textDecorationLine: 'underline' }}>
              Le client ne rentre pas avec vous ? Terminer ici
            </T>
          </Pressable>
          <ActionError error={startReturn.error ?? complete.error} />
        </Card>
      ) : null}

      {isMine && r.status === 'IN_PROGRESS' && step !== 'outbound' && step !== 'atSpot' ? (
        <Card>
          <T variant="bodyStrong">Course en cours</T>
          <T variant="small" color={colors.stone}>
            À l’arrivée, indiquez la fin de la course. Le client devra la confirmer.
          </T>
          <Button label="Terminer la course" kind="success" icon="flag" onPress={() => complete.mutate()} loading={complete.isPending} />
          <ActionError error={complete.error} />
        </Card>
      ) : null}

      {isMine && r.status === 'COMPLETED' ? (
        <T variant="small" color={colors.stone}>
          En attente de la confirmation d’arrivée par le client.
        </T>
      ) : null}

      {isMine && r.status === 'CONFIRMED' && !r.reviewedByMe ? (
        <Button label={`Noter ${r.client.fullName.split(' ')[0]}`} icon="star" onPress={() => router.push(`/review/${r.id}`)} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  // Date et statut : le statut passe sous la date s'il n'y a pas la place (grand texte, petit écran).
  head: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: space.sm,
    rowGap: space.xs,
  },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.md },
  priceBox: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: space.md },
  note: { backgroundColor: colors.lime, borderRadius: 12, padding: space.md, gap: 2 },
  contact: { flexDirection: 'row', gap: space.sm },
  half: { flex: 1, paddingHorizontal: space.md },
});
