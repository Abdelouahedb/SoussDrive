# Découvrir le Souss et excursions aller-retour — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un onglet client « Découvrir » (lieux touristiques en photos, distance et prix minimum depuis le client, page du lieu, « Y aller »), des excursions aller-retour assurées par un seul conducteur, et un onglet admin « Lieux » pour gérer les lieux et leurs photos.

**Architecture:** Les règles de l'excursion (fenêtre de retour, étape en cours, plage d'occupation du conducteur) vivent dans `packages/shared/src/excursion.ts`, utilisées par l'API et l'app. L'excursion reste une seule `RideRequest` (`tripType = ROUND_TRIP`) en `IN_PROGRESS` pendant l'aller, l'attente et le retour ; l'étape se déduit de `arrivedAt` et `returnStartedAt`. Un nouveau module NestJS `spots` sert les lieux (public pour les clients, CRUD pour l'admin) et traite les photos avec `sharp`. L'app Expo ajoute l'onglet Découvrir, la page d'un lieu, l'aller-retour dans Demander, les étapes de l'excursion et les écrans admin.

**Tech Stack:** NestJS 12 (ESM), Prisma 7 + PostgreSQL 17, Zod, sharp, Vitest + Supertest ; Expo SDK 58, expo-router, TanStack Query, Socket.IO, expo-image, expo-image-picker.

**Spec:** `docs/superpowers/specs/2026-12-06-decouvrir-le-souss-design.md`

## Global Constraints

- Retour = heure de reprise du client sur le lieu. Au plus tôt : départ + durée du trajet + **30 min**. Au plus tard : départ + **14 h** (840 min). Défaut : arrivée estimée + **3 h**, arrondi au quart d'heure supérieur, ramené dans la fenêtre.
- Prix minimum aller-retour = `computeMinPrice(distance aller × 2, …)`. `distanceKm` stocké = distance d'un trajet simple.
- Vitesse d'estimation sans OSRM : 50 km/h.
- Rappels : conducteur **45 min** avant `returnAt`, client **30 min** avant, une seule fois chacun, seulement si `returnStartedAt` est vide.
- Position du conducteur pendant l'attente : invisible pour le client avant `returnAt - 30 min` (DTO **et** événements Socket.IO).
- Plage d'occupation : de `departureAt - 60 min` à `departureAt + durée` (aller simple) ou `returnAt + durée` (excursion) ; durée absente → `distanceKm / 50 km/h`. Chevauchement interdit seulement si l'une des deux courses est une excursion.
- Lieux : nom et ville 2 à 60 caractères, note d'affluence 10 à 160, description 20 à 600, province parmi les six du Souss-Massa ; publication impossible sans photo ; contrôle de région (rectangle puis `GeoService.reverse`) à la création et à chaque changement de position.
- Photos des lieux : JPEG, PNG ou WEBP, 10 Mo au plus ; deux JPEG qualité 80 (1600 px et 800 px sur le plus grand côté), métadonnées supprimées, nom `<uuid>-1600.jpg` / `<uuid>-800.jpg` dans `UPLOAD_ROOT/spots` ; route publique avec `Cache-Control: public, max-age=604800, immutable`.
- Fil Découvrir : distances par un seul appel OSRM « table », cache en mémoire 10 min, position arrondie à 0,001° ; position absente ou hors du rectangle → centre d'Agadir (30.4278, -9.5981), `isDefault: true`. « dès » = minimum voiture, aller simple.
- Textes exacts : voir chaque tâche ; interface en français, phrases courtes, pas de majuscules décoratives.
- Interface : composants de `apps/mobile/src/components/ui` et jetons `theme/tokens` ; aucun nouveau module natif (Expo Go) ; lint strict du React Compiler ; ne jamais lancer `prettier --write` sur l'app mobile.
- API en ESM : imports relatifs avec le suffixe `.js`. Après toute modification de `packages/shared`, lancer `pnpm build:shared`.
- Tests de l'API contre la vraie base (`pnpm db:up`) et le vrai OSRM, comme les tests existants.
- Un commit par tâche sur la branche `decouvrir-le-souss`, créée depuis `main`. Message en français, une phrase qui décrit le changement, terminé par la ligne `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Ne jamais fusionner dans `main` ni pousser. Ne jamais commiter `.env`, `docs/diagrams/*.pdf`, `docs/taiga/` ni `.superpowers/`.

## Review Focus

- Événement `driver:location` envoyé au client pendant l'attente, alors que le DTO masque la position : le client ne doit recevoir aucun événement avant `returnAt - 30 min` (test dans la tâche 3).
- Deux clients qui acceptent au même moment les offres d'un même conducteur pour deux courses qui chevauchent une excursion : une seule acceptation réussit (test dans la tâche 4).
- Demandes publiées avant la migration (`durationMin` vide, `tripType = ONE_WAY`) : le fil et le contrôle d'occupation fonctionnent avec la durée estimée (tests dans les tâches 1 et 4).
- Prix d'un lieu différent du minimum de l'écran Demander pour le même départ : égal au dirham sur la page du lieu (même calcul d'itinéraire), à 1 MAD près sur la carte du fil (service « table » d'OSRM) (test dans la tâche 6).
- Double appui sur « Arrivé sur place » ou « Repartir avec le client » : la deuxième requête est refusée et l'horodatage n'est pas réécrit (test dans la tâche 3).

---

### Task 1: Paquet partagé — règles de l'excursion

**Files:**
- Create: `packages/shared/src/excursion.ts` ; export dans `packages/shared/src/index.ts`
- Modify: `packages/shared/src/enums.ts` (`TripType`, `tripTypeLabel`)
- Modify: `packages/shared/src/rules.ts` (constantes)
- Modify: `packages/shared/src/pricing.ts` (`TRIP_LEGS`, `minPriceFor`, `FALLBACK_SPEED_KMH`)
- Modify: `packages/shared/src/schemas.ts` (`quoteSchema`, `createRequestSchema`)
- Modify: `packages/shared/src/types.ts` (`QuoteDto`, `RideRequestDto`, `DriverLocationDto`, `SocketEvent`, `ReturnReminderDto`)
- Modify: `apps/api/src/pricing/routing.service.ts` (importer `FALLBACK_SPEED_KMH` au lieu de la constante locale)
- Test: `packages/shared/src/excursion.test.ts`

**Interfaces:**
- Produces :
  - `TripType = { ONE_WAY, ROUND_TRIP }` (objet `as const` + type) ; `tripTypeLabel = { ONE_WAY: 'Aller simple', ROUND_TRIP: 'Aller-retour' }`.
  - `RETURN_MIN_ON_SITE_MIN = 30`, `RETURN_MAX_AFTER_MIN = 840`, `DEFAULT_ON_SITE_MIN = 180`, `DRIVER_REMINDER_BEFORE_MIN = 45`, `CLIENT_REMINDER_BEFORE_MIN = 30`, `RETURN_LOCATION_VISIBLE_BEFORE_MIN = 30` (rules.ts).
  - `FALLBACK_SPEED_KMH = 50`, `TRIP_LEGS: Record<TripType, 1 | 2>`, `minPriceFor(distanceKm: number, tripType: TripType, vehicleType: VehicleType, s: PricingSettings): MinPriceBreakdown` (pricing.ts).
  - Dans excursion.ts, sur `type ExcursionRide = { status: RequestStatus; tripType: TripType; departureAt: Date | string; returnAt: Date | string | null; arrivedAt: Date | string | null; returnStartedAt: Date | string | null; durationMin: number | null; distanceKm: number }` :
    - `estimatedDurationMin(r: Pick<ExcursionRide, 'durationMin' | 'distanceKm'>): number`
    - `returnWindow(departureAt: Date | string, durationMin: number): { earliest: Date; latest: Date }`
    - `defaultReturnAt(departureAt: Date | string, durationMin: number): Date`
    - `excursionStep(r: Pick<ExcursionRide, 'status' | 'tripType' | 'arrivedAt' | 'returnStartedAt'>): 'outbound' | 'atSpot' | 'return' | null`
    - `driverTarget(r): 'pickup' | 'destination' | 'returnPickup' | 'home'` (MATCHED → `pickup` ; IN_PROGRESS : aller simple et `outbound` → `destination`, `atSpot` → `returnPickup`, `return` → `home`)
    - `locationVisibleToClient(r, now: Date): boolean`
    - `busyWindow(r: Pick<ExcursionRide, 'departureAt' | 'tripType' | 'returnAt' | 'durationMin' | 'distanceKm'>): { start: Date; end: Date }`
    - `conflictsWithExcursion(a, b): boolean` (vrai si l'une est `ROUND_TRIP` et que les plages se chevauchent strictement)
  - `quoteSchema` : `tripType` facultatif, défaut `'ONE_WAY'`. `createRequestSchema` : `tripType` (défaut `'ONE_WAY'`), `returnAt: z.coerce.date().optional()` ; refus « Choisissez l’heure du retour. » (chemin `returnAt`) si `ROUND_TRIP` sans `returnAt`, « Pas d’heure de retour pour un aller simple. » si `ONE_WAY` avec `returnAt`.
  - `QuoteDto` : `distanceKm` = trajet simple ; ajoute `tripType: TripType`, `totalKm: number`, `durationMin: number`.
  - `RideRequestDto` ajoute `tripType`, `returnAt: string | null`, `arrivedAt: string | null`, `returnStartedAt: string | null`, `durationMin: number | null`.
  - `DriverLocationDto.target: 'pickup' | 'destination' | 'returnPickup' | 'home'`.
  - `SocketEvent.RETURN_REMINDER = 'ride:return-reminder'` ; `ReturnReminderDto { requestId: string; text: string }`.

- [ ] **Step 1: Write the failing tests** in `packages/shared/src/excursion.test.ts` :

```ts
const at = (iso: string) => new Date(iso);
const base = { status: 'IN_PROGRESS', tripType: 'ROUND_TRIP', departureAt: at('2026-12-12T09:00:00Z'),
  returnAt: at('2026-12-12T16:00:00Z'), arrivedAt: null, returnStartedAt: null, durationMin: 48, distanceKm: 37 } as const;

describe('excursion', () => {
  it('double la distance pour le prix minimum', () => {
    expect(minPriceFor(37, 'ONE_WAY', 'CAR', DEFAULT_PRICING).minPriceMad).toBe(36);
    expect(minPriceFor(37, 'ROUND_TRIP', 'CAR', DEFAULT_PRICING).minPriceMad).toBe(72);
    expect(minPriceFor(3, 'ROUND_TRIP', 'CAR', DEFAULT_PRICING).minPriceMad).toBe(10); // prix plancher
  });
  it('borne l’heure de retour', () => {
    const w = returnWindow('2026-12-12T09:00:00Z', 48);
    expect(w.earliest.toISOString()).toBe('2026-12-12T10:18:00.000Z');
    expect(w.latest.toISOString()).toBe('2026-12-12T23:00:00.000Z');
  });
  it('propose un retour 3 h après l’arrivée, au quart d’heure', () => {
    expect(defaultReturnAt('2026-12-12T09:00:00Z', 48).toISOString()).toBe('2026-12-12T13:00:00.000Z');
    expect(defaultReturnAt('2026-12-12T20:00:00Z', 700).toISOString()).toBe('2026-12-13T10:00:00.000Z'); // ramené à la limite
  });
  it('déduit l’étape et la cible du conducteur', () => {
    expect(excursionStep(base)).toBe('outbound');
    expect(excursionStep({ ...base, arrivedAt: at('2026-12-12T10:00:00Z') })).toBe('atSpot');
    expect(excursionStep({ ...base, arrivedAt: at('2026-12-12T10:00:00Z'), returnStartedAt: at('2026-12-12T16:00:00Z') })).toBe('return');
    expect(excursionStep({ ...base, tripType: 'ONE_WAY' })).toBeNull();
    expect(driverTarget({ ...base, status: 'MATCHED' })).toBe('pickup');
    expect(driverTarget({ ...base, arrivedAt: at('2026-12-12T10:00:00Z') })).toBe('returnPickup');
  });
  it('cache la position pendant l’attente jusqu’à 30 min avant le retour', () => {
    const waiting = { ...base, arrivedAt: at('2026-12-12T10:00:00Z') };
    expect(locationVisibleToClient(waiting, at('2026-12-12T15:29:00Z'))).toBe(false);
    expect(locationVisibleToClient(waiting, at('2026-12-12T15:30:00Z'))).toBe(true);
    expect(locationVisibleToClient(base, at('2026-12-12T09:30:00Z'))).toBe(true);
  });
  it('calcule la plage d’occupation', () => {
    const one = { ...base, tripType: 'ONE_WAY', returnAt: null, departureAt: at('2026-12-12T10:00:00Z'), durationMin: 30 } as const;
    expect(busyWindow(one)).toEqual({ start: at('2026-12-12T09:00:00Z'), end: at('2026-12-12T10:30:00Z') });
    expect(busyWindow(base)).toEqual({ start: at('2026-12-12T08:00:00Z'), end: at('2026-12-12T16:48:00Z') });
    expect(busyWindow({ ...one, durationMin: null, distanceKm: 25 }).end).toEqual(at('2026-12-12T10:30:00Z'));
  });
  it('interdit seulement les chevauchements avec une excursion', () => {
    const one = { ...base, tripType: 'ONE_WAY', returnAt: null, departureAt: at('2026-12-12T12:00:00Z'), durationMin: 30 } as const;
    expect(conflictsWithExcursion(base, one)).toBe(true);
    expect(conflictsWithExcursion(one, { ...one, departureAt: at('2026-12-12T12:10:00Z') })).toBe(false);
    expect(conflictsWithExcursion(base, { ...one, departureAt: at('2026-12-12T18:00:00Z') })).toBe(false);
  });
  it('valide l’heure de retour dans la demande', () => {
    const req = { clientRequestId: crypto.randomUUID(), origin: { label: 'Agadir', lat: 30.42, lng: -9.59 },
      destination: { label: 'Paradise Valley', lat: 30.59, lng: -9.52 }, departureAt: new Date(Date.now() + 3_600_000),
      vehicleType: 'CAR', seats: 1, priceMad: 80 };
    expect(createRequestSchema.safeParse({ ...req, tripType: 'ROUND_TRIP' }).success).toBe(false);
    expect(createRequestSchema.safeParse({ ...req, returnAt: new Date(Date.now() + 7_200_000) }).success).toBe(false);
    expect(createRequestSchema.parse(req).tripType).toBe('ONE_WAY');
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm --filter @soussdrive/shared test`
Expected: FAIL (`minPriceFor` et les fonctions d'excursion n'existent pas).

- [ ] **Step 3: Implement** les constantes, enums, schémas, types et `excursion.ts` selon les signatures ci-dessus. Arrondi de `defaultReturnAt` : `Math.ceil(ms / 900_000) * 900_000`, puis `min(max(valeur, earliest), latest)`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm --filter @soussdrive/shared test && pnpm build:shared && pnpm typecheck`
Expected: tous les tests passent ; `typecheck` peut échouer dans l'API et l'app sur les nouveaux champs obligatoires de `RideRequestDto` et `QuoteDto` : c'est attendu, la tâche 2 les remplit. Si c'est le cas, vérifier seulement que l'échec ne porte que sur ces champs.

- [ ] **Step 5: Commit**

```bash
git switch -c decouvrir-le-souss
git add packages/shared apps/api/src/pricing/routing.service.ts docs/superpowers/specs/2026-12-06-decouvrir-le-souss-design.md docs/superpowers/plans/2026-12-06-decouvrir-le-souss.md
git commit -m "Règles partagées de l'excursion aller-retour : fenêtre de retour, étape, cible du conducteur, plage d'occupation et prix minimum doublé.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 2: Migration, devis et publication d'un aller-retour

**Files:**
- Modify: `apps/api/prisma/schema.prisma` ; Create: migration `decouvrir_le_souss` (`pnpm --filter api db:migrate --name decouvrir_le_souss`)
- Create: `apps/api/src/common/format-time.ts`
- Modify: `apps/api/src/pricing/pricing.service.ts`, `apps/api/src/requests/requests.service.ts`, `apps/api/src/common/mappers.ts`, `apps/api/src/requests/lifecycle.service.ts` (utiliser `formatHour`)
- Test: `apps/api/test/excursion.e2e-spec.ts` (nouveau)

**Interfaces:**
- Consumes : tâche 1 (`minPriceFor`, `returnWindow`, schémas, DTO).
- Produces :
  - Prisma : enum `TripType` ; `RideRequest.tripType TripType @default(ONE_WAY)`, `returnAt`, `arrivedAt`, `returnStartedAt`, `driverReminderSentAt`, `clientReminderSentAt` (`DateTime?`), `durationMin Int?` ; modèles `Spot` et `SpotPhoto` exactement comme dans la spec (section « Données »), utilisés à partir de la tâche 6.
  - `formatHour(d: Date): string` → « 16:00 » (`fr-MA`, `Africa/Casablanca`), aussi utilisé par `LifecycleService.start`.
  - `PricingService.quote(input & { tripType?: TripType }): Promise<QuoteDto>` : `routing.route()` (distance et durée du trajet simple), `minPriceFor`, `distanceKm` = trajet simple, `totalKm` = `distanceKm × TRIP_LEGS`.
  - `toRequest` remplit les nouveaux champs du DTO.

- [ ] **Step 1: Write the failing test** `apps/api/test/excursion.e2e-spec.ts`, même installation que `ride-flow.e2e-spec.ts` (application, `register`, nettoyage des demandes et des utilisateurs créés). Comptes : clients `client`, `other`, `a`, `b` ; conducteurs `d1`, `d2` en voiture, permis `APPROVED` et solde de 100 MAD posés en base. Aides du fichier, utilisées par les tâches 3 à 5 :
  - `ride(clientId, status: RequestStatus, departureAt: Date, extra = {})` : celle de `ride-flow`, avec un statut quelconque ;
  - `settings = await app.get(SettingsService).get()` dans `beforeAll` : les réglages de prix réels de la base, jamais `DEFAULT_PRICING` ;
  - `excursion(extra: Partial<Prisma.RideRequestUncheckedCreateInput> = {})` : `ROUND_TRIP` de `client`, Agadir, Talborjt (30.4249, -9.5995) → Paradise Valley, Aourir (30.5894, -9.5228), `departureAt = inHours(1)`, `returnAt = inHours(6)`, `durationMin = 48`, `distanceKm = 37`, `minPriceMad = 72`, `priceMad = 80`, statut `OPEN`, voiture, 1 place ; `extra` l'emporte.

```ts
it('publie un aller-retour dans la fenêtre de retour', async () => {
  const trip = { origin: { label: 'Agadir, Talborjt', lat: 30.4249, lng: -9.5995 },
    destination: { label: 'Paradise Valley, Aourir', lat: 30.5894, lng: -9.5228 }, vehicleType: 'CAR' };
  const one = await http().post('/pricing/quote').set(auth(client)).send(trip).expect(200);
  const q = await http().post('/pricing/quote').set(auth(client)).send({ ...trip, tripType: 'ROUND_TRIP' }).expect(200);
  expect(q.body.distanceKm).toBe(one.body.distanceKm);
  expect(q.body.totalKm).toBeCloseTo(one.body.distanceKm * 2, 2);
  expect(q.body.minPriceMad).toBe(minPriceFor(one.body.distanceKm, 'ROUND_TRIP', 'CAR', settings).minPriceMad);

  const dep = new Date(Date.now() + 7_200_000);
  const min = (m: number) => new Date(dep.getTime() + m * 60_000).toISOString();
  const body = (returnAt?: string) => ({ ...trip, tripType: 'ROUND_TRIP', clientRequestId: randomUUID(),
    departureAt: dep.toISOString(), seats: 2, priceMad: q.body.minPriceMad, returnAt });
  const early = await http().post('/requests').set(auth(client)).send(body(min(q.body.durationMin + 29))).expect(400);
  expect(early.body.message).toMatch(/^Le retour doit être au plus tôt à \d\d:\d\d/);
  const late = await http().post('/requests').set(auth(client)).send(body(min(841))).expect(400);
  expect(late.body.message).toMatch(/^Le retour doit avoir lieu au plus tard 14 h après le départ/);
  await http().post('/requests').set(auth(client)).send({ ...body(), returnAt: undefined }).expect(400);
  await http().post('/requests').set(auth(client)).send({ ...body(min(300)), priceMad: q.body.minPriceMad - 1 }).expect(400);

  const ok = await http().post('/requests').set(auth(client)).send(body(min(q.body.durationMin + 30))).expect(201);
  expect(ok.body).toMatchObject({ tripType: 'ROUND_TRIP', distanceKm: one.body.distanceKm, minPriceMad: q.body.minPriceMad,
    durationMin: q.body.durationMin, arrivedAt: null, returnStartedAt: null });
  await http().post('/requests').set(auth(client)).send(body(min(840))).expect(201);
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm --filter api test:e2e -- excursion`
Expected: FAIL (`totalKm` absent, `tripType` refusé ou ignoré).

- [ ] **Step 3: Write the migration and the code.** Dans `RequestsService.create`, après le devis : si `ROUND_TRIP`, `returnWindow(departureAt, quote.durationMin)` ; trop tôt → 400 `Le retour doit être au plus tôt à ${formatHour(earliest)} : le trajet dure environ ${durée} et il faut au moins 30 min sur place.` (durée : « 50 min », « 2 h 59 ») ; trop tard → 400 `Le retour doit avoir lieu au plus tard 14 h après le départ, soit ${formatHour(latest)}.` Enregistrer `tripType`, `returnAt`, `durationMin`.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter api test:e2e && pnpm --filter api test && pnpm --filter api typecheck`
Expected: PASS, y compris `ride-flow.e2e-spec.ts` (les allers simples ne changent pas).

- [ ] **Step 5: Commit** — « Publication d'une excursion aller-retour : heure de retour vérifiée par l'API, prix minimum sur l'aller et le retour, tables des lieux. »

### Task 3: Étapes de l'excursion et position du conducteur

**Files:**
- Modify: `apps/api/src/requests/lifecycle.service.ts`, `apps/api/src/requests/requests.controller.ts`, `apps/api/src/common/mappers.ts`
- Test: `apps/api/test/excursion.e2e-spec.ts`

**Interfaces:**
- Consumes : tâche 1 (`excursionStep`, `driverTarget`, `locationVisibleToClient`), tâche 2 (colonnes).
- Produces :
  - `LifecycleService.arrive(id: string, driverId: string): Promise<void>` — `updateMany` où `{ id, driverId, status: 'IN_PROGRESS', tripType: 'ROUND_TRIP', arrivedAt: null }` → `arrivedAt = now` ; sinon 409 « L’arrivée sur place ne peut pas être signalée : ce n’est pas une excursion en cours, ou elle est déjà signalée. »
  - `LifecycleService.startReturn(id: string, driverId: string): Promise<void>` — où `{ …, arrivedAt: { not: null }, returnStartedAt: null }` → `returnStartedAt = now` ; sinon 409 « Le retour ne peut pas commencer : signalez d’abord votre arrivée sur place. »
  - Routes `POST /requests/:id/arrive` et `POST /requests/:id/return` (conducteur, `HttpCode(204)` comme `start`), qui envoient `REQUEST_UPDATED`.
  - `toRequest(r, viewerId, now = new Date())` : `driverLocation.target = driverTarget(r)` ; pour le client, `driverLocation = null` si `!locationVisibleToClient(r, now)`.
  - `updateDriverLocation` : point visé = origine pour `pickup` et `home`, destination pour `destination` et `returnPickup` ; l'événement `DRIVER_LOCATION` n'est envoyé au client que si `locationVisibleToClient(ride, new Date())`.

- [ ] **Step 1: Write the failing tests** (même fichier ; courses préparées avec l'aide `ride(...)` de `ride-flow`, étendue à `tripType`, `returnAt`, `durationMin`, `driverId`) :

```ts
it('déroule une excursion de bout en bout', async () => {
  // Publication, offre de d1 au prix demandé, acceptation, puis démarrage (départ dans 30 min).
  await http().post(`/requests/${id}/arrive`).set(auth(d1)).expect(204);
  await http().post(`/requests/${id}/arrive`).set(auth(d1)).expect(409);
  const first = await prisma.rideRequest.findUniqueOrThrow({ where: { id } });
  await http().post(`/requests/${id}/return`).set(auth(d1)).expect(204);
  await http().post(`/requests/${id}/return`).set(auth(d1)).expect(409);
  const again = await prisma.rideRequest.findUniqueOrThrow({ where: { id } });
  expect(again.arrivedAt).toEqual(first.arrivedAt);
  await http().post(`/requests/${id}/complete`).set(auth(d1)).expect(204);
  await http().post(`/requests/${id}/confirm`).set(auth(client)).expect(204);
  const c = await prisma.commission.findFirstOrThrow({ where: { requestId: id } });
  expect(c.amountMad).toBe(splitFare(price, settings.commissionRate).commissionMad);
});

it('refuse les étapes hors excursion ou dans le désordre', async () => {
  const oneWay = await ride(client.user.id, 'IN_PROGRESS', inHours(0.5), { driverId: d1.user.id });
  await http().post(`/requests/${oneWay.id}/arrive`).set(auth(d1)).expect(409);
  const exc = await excursion({ driverId: d1.user.id, status: 'IN_PROGRESS' });
  await http().post(`/requests/${exc.id}/return`).set(auth(d1)).expect(409);
  await http().post(`/requests/${exc.id}/arrive`).set(auth(d2)).expect(409);
});

it('cache la position du conducteur au client pendant l’attente', async () => {
  const exc = await excursion({ driverId: d1.user.id, status: 'IN_PROGRESS', arrivedAt: new Date(),
    returnAt: inHours(2), driverLat: 30.59, driverLng: -9.52, driverLocatedAt: new Date() });
  expect((await http().get(`/requests/${exc.id}`).set(auth(client))).body.driverLocation).toBeNull();
  expect((await http().get(`/requests/${exc.id}`).set(auth(d1))).body.driverLocation.target).toBe('returnPickup');
  await prisma.rideRequest.update({ where: { id: exc.id }, data: { returnAt: inHours(0.4) } });
  expect((await http().get(`/requests/${exc.id}`).set(auth(client))).body.driverLocation.target).toBe('returnPickup');
});

it('n’envoie pas la position au client par Socket.IO pendant l’attente', async () => {
  const exc = await excursion({ driverId: d1.user.id, status: 'IN_PROGRESS', arrivedAt: new Date(), returnAt: inHours(2) });
  const spy = vi.spyOn(app.get(RealtimeService), 'toUsers');
  await app.get(LifecycleService).updateDriverLocation(exc.id, d1.user.id, { lat: 30.5, lng: -9.6 });
  const sent = spy.mock.calls.filter(([, ev]) => ev === SocketEvent.DRIVER_LOCATION);
  expect(sent).toHaveLength(1);
  expect(sent[0]![0]).not.toContain(client.user.id);
  spy.mockRestore();
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm --filter api test:e2e -- excursion`
Expected: FAIL (404 sur `/arrive`).

- [ ] **Step 3: Implement** `arrive`, `startReturn`, les routes, `toRequest(r, viewerId, now)` et le choix de la cible et des destinataires dans `updateDriverLocation`.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter api test:e2e && pnpm --filter api typecheck`
Expected: PASS.

- [ ] **Step 5: Commit** — « Étapes de l'excursion : arrivée sur place et départ du retour, position du conducteur cachée au client pendant l'attente. »

### Task 4: Pas d'autre course pendant une excursion

**Files:**
- Create: `apps/api/src/requests/availability.ts`
- Modify: `apps/api/src/requests/offers.service.ts` (`submit`, `accept`), `apps/api/src/requests/lifecycle.service.ts` (`start`), `apps/api/src/requests/requests.service.ts` (`feed`)
- Test: `apps/api/test/excursion.e2e-spec.ts`

**Interfaces:**
- Consumes : tâche 1 (`busyWindow`, `conflictsWithExcursion`), tâche 2 (`formatHour`).
- Produces :
  - `findExcursionConflict(db: Prisma.TransactionClient | PrismaService, driverId: string, ride: RideRequest): Promise<RideRequest | null>` : courses du conducteur en `MATCHED` ou `IN_PROGRESS`, autres que `ride.id`, qui vérifient `conflictsWithExcursion`.
  - `conflictMessage(ride: RideRequest, other: RideRequest): string` :
    - `other` est une excursion : `Vous avez une excursion de ${formatHour(other.departureAt)} à ${formatHour(busyWindow(other).end)} : vous ne pouvez pas prendre de course pendant ce temps.`
    - sinon (`ride` est l'excursion) : `Cette excursion chevauche votre course de ${formatHour(other.departureAt)} : vous ne pouvez pas prendre les deux.`
  - `submit` : conflit → 409 avec `conflictMessage`. `accept` : dans la transaction, d'abord `SELECT 1 FROM "DriverProfile" WHERE "userId" = $1 FOR UPDATE` (sérialise les acceptations d'un même conducteur), puis conflit → 409 « Ce conducteur n’est plus disponible à cette heure-là. Choisissez une autre offre. » `start` : autre excursion `IN_PROGRESS` du conducteur → 409 « Terminez d’abord votre excursion en cours. »
  - `feed` : retire les demandes qui vérifient `conflictsWithExcursion` avec une course `MATCHED` ou `IN_PROGRESS` du conducteur.

- [ ] **Step 1: Write the failing tests** (`describe('Disponibilité du conducteur')`, solde et permis de d1 réglés comme dans `ride-flow`) :

```ts
it('bloque les courses qui chevauchent une excursion acceptée', async () => {
  await excursion({ driverId: d1.user.id, status: 'MATCHED', departureAt: inHours(3), returnAt: inHours(9), durationMin: 50 });
  const during = await ride(other.user.id, 'OPEN', inHours(5));
  const res = await http().post(`/requests/${during.id}/offers`).set(auth(d1)).send({ priceMad: 30 }).expect(409);
  expect(res.body.message).toMatch(/^Vous avez une excursion de \d\d:\d\d à \d\d:\d\d/);
  const after = await ride(other.user.id, 'OPEN', inHours(11));
  await http().post(`/requests/${after.id}/offers`).set(auth(d1)).send({ priceMad: 30 }).expect(201);
  const feed = await http().get('/requests/feed').set(auth(d1)).expect(200);
  expect(feed.body.map((r: { id: string }) => r.id)).not.toContain(during.id);
});

it('bloque une excursion qui chevauche une course acceptée, mais pas deux allers simples', async () => {
  await ride(other.user.id, 'MATCHED', inHours(4), { driverId: d2.user.id });
  const exc = await excursion({ clientId: other.user.id, status: 'OPEN', departureAt: inHours(3), returnAt: inHours(8) });
  const res = await http().post(`/requests/${exc.id}/offers`).set(auth(d2)).send({ priceMad: 200 }).expect(409);
  expect(res.body.message).toMatch(/^Cette excursion chevauche votre course de/);
  const near = await ride(other.user.id, 'OPEN', inHours(4.1));
  await http().post(`/requests/${near.id}/offers`).set(auth(d2)).send({ priceMad: 30 }).expect(201);
});

it('compte la durée estimée des demandes publiées avant la migration', async () => {
  // Excursion occupée de 29 h à 34 h 50 (départ − 1 h, retour + 50 min).
  await excursion({ driverId: d1.user.id, status: 'MATCHED', departureAt: inHours(30), returnAt: inHours(34), durationMin: 50 });
  // Sans durée enregistrée, 120 km comptent pour 2 h 24 : 27 h → 29 h 24, donc chevauchement.
  const old = await ride(other.user.id, 'OPEN', inHours(27), { durationMin: null, distanceKm: 120 });
  await http().post(`/requests/${old.id}/offers`).set(auth(d1)).send({ priceMad: 150 }).expect(409);
  const earlier = await ride(other.user.id, 'OPEN', inHours(26), { durationMin: null, distanceKm: 120 }); // finit à 28 h 24
  await http().post(`/requests/${earlier.id}/offers`).set(auth(d1)).send({ priceMad: 150 }).expect(201);
});

it('n’accepte qu’une des deux offres simultanées d’un même conducteur', async () => {
  // d1 a offert sur une excursion E (cliente A) et sur une course C qui chevauche E (cliente B).
  const results = await Promise.allSettled([
    http().post(`/offers/${offerOnE}/accept`).set(auth(a)),
    http().post(`/offers/${offerOnC}/accept`).set(auth(b)),
  ]);
  const codes = results.map((r) => (r.status === 'fulfilled' ? r.value.status : 0)).sort();
  expect(codes).toEqual([204, 409]);
});

it('refuse de démarrer pendant une autre excursion en cours, puis libère le conducteur', async () => {
  const exc = await excursion({ driverId: d1.user.id, status: 'IN_PROGRESS', departureAt: inHours(-1), returnAt: inHours(0.5) });
  const next = await ride(other.user.id, 'MATCHED', inHours(0.2), { driverId: d1.user.id });
  const res = await http().post(`/requests/${next.id}/start`).set(auth(d1)).expect(409);
  expect(res.body.message).toBe('Terminez d’abord votre excursion en cours.');
  await http().post(`/requests/${exc.id}/complete`).set(auth(d1)).expect(204);
  await http().post(`/requests/${next.id}/start`).set(auth(d1)).expect(204);
});
```

(`next` a été accepté avant que l'excursion ne soit en cours ; le test le prépare directement en base pour vérifier la garde de `start`.)

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm --filter api test:e2e -- excursion`
Expected: FAIL (offres acceptées en 201 malgré le chevauchement).

- [ ] **Step 3: Implement** `availability.ts` et les quatre contrôles.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter api test:e2e && pnpm --filter api typecheck`
Expected: PASS.

- [ ] **Step 5: Commit** — « Un conducteur en excursion ne peut pas prendre d'autre course qui la chevauche : contrôle à l'offre, à l'acceptation, au démarrage et dans le fil. »

### Task 5: Rappels du retour

**Files:**
- Modify: `apps/api/src/requests/expiry.service.ts` (+ injection de `PushService` ; importer `PushModule` dans `RequestsModule` s'il n'est pas global)
- Test: `apps/api/test/excursion.e2e-spec.ts`

**Interfaces:**
- Consumes : tâche 1 (constantes, `SocketEvent.RETURN_REMINDER`, `ReturnReminderDto`), tâche 2 (`formatHour`, colonnes).
- Produces : `ExpiryService.run(now)` renvoie `{ expired, confirmed, reminders }`. Pour chaque excursion `IN_PROGRESS` sans `returnStartedAt` :
  - conducteur, si `returnAt <= now + 45 min` et `driverReminderSentAt` vide : `updateMany` conditionnel (`driverReminderSentAt: null`) puis envoi de `Retour de ${prénom du client} à ${destLabel} à ${formatHour(returnAt)}` ;
  - client, si `returnAt <= now + 30 min` et `clientReminderSentAt` vide : `Votre conducteur revient vous chercher à ${formatHour(returnAt)}.`
  - envoi = `realtime.toUsers([userId], SocketEvent.RETURN_REMINDER, { requestId, text })` + `push.notifyUser(userId, { title: 'Retour de l’excursion', body: text, data: { type: 'request', requestId } })`.

- [ ] **Step 1: Write the failing test**

```ts
it('envoie chaque rappel une seule fois, avant le retour', async () => {
  const now = new Date();
  const exc = await excursion({ driverId: d1.user.id, status: 'IN_PROGRESS', arrivedAt: now,
    returnAt: new Date(now.getTime() + 40 * 60_000), destLabel: 'Paradise Valley, Aourir' });
  const spy = vi.spyOn(app.get(RealtimeService), 'toUsers');
  const expiry = app.get(ExpiryService);
  expect((await expiry.run(now)).reminders).toBe(1);
  const reminders = () => spy.mock.calls.filter(([, ev]) => ev === SocketEvent.RETURN_REMINDER);
  expect(reminders()[0]![2]).toEqual({ requestId: exc.id, text: expect.stringMatching(/^Retour de Test à Paradise Valley, Aourir à \d\d:\d\d$/) });
  expect((await expiry.run(new Date(now.getTime() + 15 * 60_000))).reminders).toBe(1); // le client
  expect((await expiry.run(new Date(now.getTime() + 20 * 60_000))).reminders).toBe(0);
  const done = await excursion({ driverId: d2.user.id, status: 'IN_PROGRESS', arrivedAt: now, returnStartedAt: now,
    returnAt: new Date(now.getTime() + 10 * 60_000) });
  expect((await expiry.run(now)).reminders).toBe(0);
  spy.mockRestore();
});
```

(Le prénom vient de `register` : `Test CLIENT 1` → « Test ». `done` n'est pas utilisé autrement que pour prouver qu'aucun rappel ne part.)

- [ ] **Step 2: Run it to verify it fails** — `pnpm --filter api test:e2e -- excursion` → FAIL (`reminders` indéfini).
- [ ] **Step 3: Implement** les rappels dans `run`, après les expirations.
- [ ] **Step 4: Run the tests** — `pnpm --filter api test:e2e && pnpm --filter api typecheck` → PASS.
- [ ] **Step 5: Commit** — « Rappels du retour d'excursion : au conducteur 45 min avant, au client 30 min avant, par Socket.IO et par notification push. »

### Task 6: Lieux — API publique

**Files:**
- Create: `packages/shared/src/spots.ts` (export dans `index.ts`)
- Create: `apps/api/src/spots/spots.module.ts`, `spots.controller.ts`, `spots.service.ts`, `spot-photos.ts` ; Modify: `apps/api/src/app.module.ts`
- Test: `apps/api/test/spots.e2e-spec.ts`

**Interfaces:**
- Consumes : tâche 1 (`minPriceFor`), tâche 2 (modèles `Spot`, `SpotPhoto`), `RoutingService.fromOneToMany`, `SettingsService.get`.
- Produces :
  - `SOUSS_PROVINCES = ['Agadir Ida-Outanane', 'Inezgane-Aït Melloul', 'Chtouka-Aït Baha', 'Taroudant', 'Tiznit', 'Tata'] as const` ; `DEFAULT_ORIGIN = { label: 'Agadir (centre)', lat: 30.4278, lng: -9.5981 }`.
  - `spotsQuerySchema = z.object({ lat: z.coerce.number().min(-90).max(90).optional(), lng: …, sort: z.enum(['popular', 'near']).default('popular') })`.
  - `SpotOriginDto { lat: number; lng: number; isDefault: boolean }`.
  - `SpotCardDto { id; name; city; province; coverUrl: string; distanceKm: number; durationMin: number; distanceSource: 'route' | 'estimate'; oneWayMinMad: number }`.
  - `SpotListDto { origin: SpotOriginDto; spots: SpotCardDto[] }`.
  - `SpotDetailDto extends SpotCardDto { lat; lng; crowdNote; description; photos: { url: string; credit: string | null }[]; roundTripMinMad: number; origin: SpotOriginDto }`.
  - URL de photo relative à l'API : `/spots/photos/<file>-800.jpg` (couverture, `coverUrl`) et `-1600.jpg` (page du lieu).
  - `SPOT_PHOTO_DIR = join(UPLOAD_ROOT, 'spots')` (créé au démarrage) ; `SPOT_FILE_RE = /^[0-9a-f-]{36}-(800|1600)\.jpg$/`.
  - `SpotsService.list(q): Promise<SpotListDto>`, `SpotsService.detail(id, q): Promise<SpotDetailDto>`, `SpotsService.bumpVersion(): void` (vide le cache des distances ; appelée par la tâche 7).
  - Routes : `GET /spots`, `GET /spots/:id` (connectés) ; `GET /spots/photos/:file` (`@Public()`, `Content-Type: image/jpeg`, `Cache-Control: public, max-age=604800, immutable`, 404 si le nom ne vérifie pas `SPOT_FILE_RE` ou si le fichier manque).
  - Origine : `lat`/`lng` fournis et dans `SOUSS_MASSA_BOUNDS` → arrondis à 3 décimales, `isDefault: false` ; sinon `DEFAULT_ORIGIN`, `isDefault: true`. Liste : distances par `routing.fromOneToMany` (un appel), cache clé `${lat},${lng}|${version}`, 10 min. Page d'un lieu : `routing.route(origin, spot)`, comme `PricingService.quote`, pour que son prix soit exactement celui de l'écran Demander.

- [ ] **Step 1: Write the failing tests** — `settings` lu en base comme dans la tâche 2 ; lieux créés en base pour le test (trois publiés avec une `SpotPhoto` chacun : Paradise Valley rang 1, Taghazout rang 2, Agadir Oufella rang 3 ; un masqué), supprimés à la fin :

```ts
it('liste les lieux publiés par rang ou par distance', async () => {
  const pop = await http().get('/spots').set(auth(client)).expect(200);
  expect(pop.body.origin).toEqual({ lat: 30.4278, lng: -9.5981, isDefault: true });
  expect(pop.body.spots.map((s: SpotCardDto) => s.name)).toEqual(['Paradise Valley', 'Taghazout', 'Agadir Oufella']);
  const near = await http().get('/spots?lat=30.54361&lng=-9.70939&sort=near').set(auth(client)).expect(200);
  expect(near.body.origin).toEqual({ lat: 30.544, lng: -9.709, isDefault: false });
  expect(near.body.spots[0].name).toBe('Taghazout');
  const far = await http().get('/spots?lat=31.6295&lng=-7.9811').set(auth(client)).expect(200); // Marrakech
  expect(far.body.origin.isDefault).toBe(true);
  await http().get(`/spots/${hidden.id}`).set(auth(client)).expect(404);
});

it('affiche le même prix minimum que l’écran Demander', async () => {
  const list = await http().get('/spots?lat=30.4249&lng=-9.5995').set(auth(client)).expect(200);
  const card = list.body.spots.find((s: SpotCardDto) => s.name === 'Paradise Valley');
  const o = list.body.origin;
  const quote = await http().post('/pricing/quote').set(auth(client)).send({ vehicleType: 'CAR',
    origin: { label: 'Départ', lat: o.lat, lng: o.lng }, destination: { label: 'Paradise Valley', lat: 30.5894, lng: -9.5228 } }).expect(200);
  const detail = await http().get(`/spots/${card.id}?lat=30.4249&lng=-9.5995`).set(auth(client)).expect(200);
  expect(detail.body.oneWayMinMad).toBe(quote.body.minPriceMad);
  expect(Math.abs(card.oneWayMinMad - quote.body.minPriceMad)).toBeLessThanOrEqual(1);
  expect(detail.body.roundTripMinMad).toBe(minPriceFor(detail.body.distanceKm, 'ROUND_TRIP', 'CAR', settings).minPriceMad);
  expect(detail.body.photos[0].url).toMatch(/^\/spots\/photos\/[0-9a-f-]{36}-1600\.jpg$/);
});

it('sert les photos sans connexion, et rien d’autre', async () => {
  await writeFile(join(SPOT_PHOTO_DIR, `${photoId}-800.jpg`), jpegBytes);
  const res = await http().get(`/spots/photos/${photoId}-800.jpg`).expect(200);
  expect(res.headers['content-type']).toBe('image/jpeg');
  expect(res.headers['cache-control']).toBe('public, max-age=604800, immutable');
  await http().get('/spots/photos/..%2F..%2F.env').expect(404);
  await http().get(`/spots/photos/${randomUUID()}-800.jpg`).expect(404);
});
```

- [ ] **Step 2: Run them to verify they fail** — `pnpm --filter api test:e2e -- spots` → FAIL (404 sur `/spots`).
- [ ] **Step 3: Implement** le paquet partagé, le module et ses routes.
- [ ] **Step 4: Run the tests** — `pnpm build:shared && pnpm --filter api test:e2e && pnpm --filter api typecheck` → PASS.
- [ ] **Step 5: Commit** — « Lieux à découvrir : liste et page d'un lieu avec distance et prix minimum depuis le client, photos servies publiquement. »

### Task 7: Lieux — administration et traitement des photos

**Files:**
- Create: `apps/api/src/spots/admin-spots.controller.ts`, `apps/api/src/spots/admin-spots.service.ts`
- Modify: `apps/api/src/spots/spot-photos.ts` (traitement), `apps/api/src/spots/spots.module.ts`, `packages/shared/src/spots.ts` (schémas et DTO admin)
- Test: `apps/api/test/spots.e2e-spec.ts`

**Interfaces:**
- Consumes : tâche 6 (`SPOT_PHOTO_DIR`, `bumpVersion`), `GeoService.reverse`, `isInSoussMassaBounds`, `OUT_OF_REGION_MESSAGE`.
- Produces :
  - `spotInputSchema` (`name`, `city` 2–60 ; `province: z.enum(SOUSS_PROVINCES)` ; `lat`, `lng` ; `crowdNote` 10–160 ; `description` 20–600 ; `published` booléen, défaut `false`), `spotUpdateSchema = spotInputSchema.partial()`, `idOrderSchema = z.object({ ids: z.array(z.uuid()).min(1).max(100) })`, `photoCreditSchema = z.object({ credit: z.string().trim().max(200).optional() })`.
  - `AdminSpotDto { id; name; city; province; lat; lng; crowdNote; description; rank: number; published: boolean; photos: { id: string; url: string /* -800 */; credit: string | null; position: number }[]; updatedAt: string }`.
  - `processSpotPhoto(input: Buffer): Promise<string>` : `sharp(input).rotate()`, puis pour 1600 et 800 : `resize({ width: n, height: n, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 })` vers `SPOT_PHOTO_DIR/<uuid>-<n>.jpg` (sans `withMetadata`, donc sans EXIF) ; renvoie `<uuid>`. Aussi utilisée par la tâche 8. `removeSpotPhotoFiles(file: string): Promise<void>`.
  - Routes `@Roles('ADMIN')` sous `admin/spots` : `GET /`, `POST /`, `PATCH /:id`, `DELETE /:id` (204), `PUT /order` (204), `POST /:id/photos` (multipart, champ `photo`, multer en mémoire, 10 Mo, JPEG/PNG/WEBP sinon 400 « Envoyez une photo au format JPEG, PNG ou WEBP. »), `PATCH /:id/photos/:photoId`, `DELETE /:id/photos/:photoId` (204), `PUT /:id/photos/order` (204). Toute écriture appelle `bumpVersion()`.
  - Règles : position hors région → 400 `OUT_OF_REGION_MESSAGE` ; création → `rank = max + 1` ; publier sans photo → 400 « Ajoutez au moins une photo avant de publier ce lieu. » ; retirer la dernière photo d'un lieu publié → `published = false` ; `PUT /order` et `PUT /:id/photos/order` exigent exactement tous les identifiants → sinon 400 « La liste doit contenir tous les lieux. » / « La liste doit contenir toutes les photos du lieu. ».

- [ ] **Step 1: Write the failing tests**

```ts
it('réserve la gestion des lieux à l’admin et refuse un lieu hors région', async () => {
  await http().post('/admin/spots').set(auth(client)).send(valid).expect(403);
  const out = await http().post('/admin/spots').set(auth(admin)).send({ ...valid, lat: 29.4436, lng: -10.1197 }).expect(400); // Legzira
  expect(out.body.message).toBe(OUT_OF_REGION_MESSAGE);
});

it('crée un lieu masqué, refuse de le publier sans photo, puis le publie', async () => {
  const s = await http().post('/admin/spots').set(auth(admin)).send(valid).expect(201);
  expect(s.body).toMatchObject({ published: false, rank: maxRank + 1, photos: [] });
  const no = await http().patch(`/admin/spots/${s.body.id}`).set(auth(admin)).send({ published: true }).expect(400);
  expect(no.body.message).toBe('Ajoutez au moins une photo avant de publier ce lieu.');
  const withGps = await sharp({ create: { width: 2400, height: 1200, channels: 3, background: '#88aa66' } })
    .withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '30/1 35/1 0/1' } }).jpeg().toBuffer();
  const p = await http().post(`/admin/spots/${s.body.id}/photos`).set(auth(admin))
    .field('credit', 'Photo : SoussDrive').attach('photo', withGps, 'a.jpg').expect(201);
  const file = p.body.photos[0].url.match(/([0-9a-f-]{36})-800\.jpg$/)![1];
  const big = await sharp(join(SPOT_PHOTO_DIR, `${file}-1600.jpg`)).metadata();
  expect([big.width, big.height, big.exif]).toEqual([1600, 800, undefined]);
  await http().patch(`/admin/spots/${s.body.id}`).set(auth(admin)).send({ published: true }).expect(200);
  await http().delete(`/admin/spots/${s.body.id}/photos/${p.body.photos[0].id}`).set(auth(admin)).expect(204);
  expect((await prisma.spot.findUniqueOrThrow({ where: { id: s.body.id } })).published).toBe(false);
  await http().post(`/admin/spots/${s.body.id}/photos`).set(auth(admin)).attach('photo', Buffer.from('pas une image'), 'a.heic').expect(400);
});

it('réordonne seulement avec la liste complète et supprime les fichiers', async () => {
  await http().put('/admin/spots/order').set(auth(admin)).send({ ids: [someId] }).expect(400);
  await http().put('/admin/spots/order').set(auth(admin)).send({ ids: [...allIds].reverse() }).expect(204);
  await http().delete(`/admin/spots/${s.id}`).set(auth(admin)).expect(204);
  await expect(access(join(SPOT_PHOTO_DIR, `${file}-800.jpg`))).rejects.toThrow();
});
```

(`valid` = Paradise Valley, province `Agadir Ida-Outanane`, textes aux longueurs permises. Les tests remettent les rangs des lieux de démonstration dans leur ordre d'origine à la fin.)

- [ ] **Step 2: Run them to verify they fail** — `pnpm --filter api test:e2e -- spots` → FAIL (404 sur `/admin/spots`).
- [ ] **Step 3: Implement** le contrôleur, le service et `processSpotPhoto`.
- [ ] **Step 4: Run the tests** — `pnpm build:shared && pnpm --filter api test:e2e && pnpm --filter api lint && pnpm --filter api typecheck` → PASS.
- [ ] **Step 5: Commit** — « Administration des lieux : création, modification, ordre, publication, photos redimensionnées et sans métadonnées. »

### Task 8: Lieux de démonstration, photos Wikimedia et README

**Files:**
- Create: `apps/api/src/spots/demo-spots.ts`, `apps/api/src/spots/demo-spots.spec.ts`, `apps/api/scripts/download-spot-photos.ts`
- Modify: `apps/api/prisma/seed.ts`, `apps/api/package.json` (`"spots:photos": "tsx scripts/download-spot-photos.ts"`), `README.md`

**Interfaces:**
- Consumes : tâche 7 (`processSpotPhoto`, `spotInputSchema`), tâche 6 (`SOUSS_PROVINCES`).
- Produces : `DEMO_SPOTS: { name; city; province; lat; lng; crowdNote; description; commons: string[] /* titres « File:… » */ }[]`, dans l'ordre « Populaires ».

- [ ] **Step 1: Write the failing test** `demo-spots.spec.ts` :

```ts
it('propose 20 lieux valides, tous dans le Souss-Massa', () => {
  expect(DEMO_SPOTS).toHaveLength(20);
  for (const s of DEMO_SPOTS) {
    expect(spotInputSchema.safeParse(s).success, s.name).toBe(true);
    expect(isInSoussMassaBounds(s), s.name).toBe(true);
    expect(s.commons.length, s.name).toBeGreaterThan(0);
  }
  expect(new Set(DEMO_SPOTS.map((s) => s.name)).size).toBe(20);
  expect(DEMO_SPOTS.map((s) => s.name)).not.toContain('Mirleft');
});
```

- [ ] **Step 2: Run it** — `pnpm --filter api test -- demo-spots` → FAIL (module absent).

- [ ] **Step 3: Write `DEMO_SPOTS`** : les 20 lieux du tableau de la spec (« Lieux de démonstration »), dans cet ordre de popularité : Paradise Valley, Taghazout, Imsouane, Tafraout, Agadir Oufella, Cap Ghir, Parc national Souss-Massa, cascades d'Imouzzer, remparts de Taroudant, vallée des Ameln, plage de Tamraght, Aglou Plage, médina de Tiznit, pierres peintes de Tafraout, plage de Tifnit, Tiout, Taliouine, gorges d'Aït Mansour, kasbah de Tizourgane, empreintes de dinosaures d'Anza. Positions déjà vérifiées : Paradise Valley (30.5894, -9.5228), Taghazout (30.5436, -9.7094), Imsouane (30.8433, -9.8186), Tafraout (29.7167, -8.9667), Agadir Oufella (30.4303, -9.6247), Parc Souss-Massa (30.075, -9.67), remparts de Taroudant (30.471, -8.8806), cascades d'Imouzzer (30.673, -9.48) ; les autres viennent de Wikipédia ou d'OpenStreetMap, et la province de chacun est vérifiée sur une source officielle (HCP ou site de la région). Fichiers Commons déjà vérifiés : `Paradise_Valley_palmiers.jpg`, `Plage_Sud_Imsouane_-_2023.jpg`, `Napoleon’s_Hat_in_Morocco_Tafraoute.jpeg`, `Taghazout_street_-_2026-02-02.jpg`, `AGADIR_OFELLA.jpg`, `Lighthouse_Cap_Ghir-IMGP0738.jpg`, `Taroudannt_main_gate.jpg` ; pour les autres, chercher sur Commons une photo du lieu lui-même, sous licence CC BY, CC BY-SA ou domaine public. Textes : affluence et description factuelles, sans ton publicitaire, vérifiées sur au moins deux sources.

- [ ] **Step 4: Run the test** — `pnpm --filter api test -- demo-spots` → PASS.

- [ ] **Step 5: Seed et script.** `seed.ts` crée chaque lieu de `DEMO_SPOTS` absent (recherche par nom), rang = position dans la liste, `published: false`. Le script, pour chaque lieu sans photo : pour chaque titre, `GET https://commons.wikimedia.org/w/api.php?action=query&titles=<titre>&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=1600&format=json` avec l'en-tête `User-Agent: SoussDrive-demo/1.0`, une requête par seconde au plus (Commons répond 429 sinon) ; télécharge `thumburl`, `processSpotPhoto`, crédit `Photo : ${Artist sans HTML}, ${LicenseShortName}, Wikimedia Commons` ; puis publie les lieux qui ont au moins une photo. Sans réseau : message « Impossible de joindre Wikimedia Commons : les lieux restent masqués. Relancez pnpm --filter api spots:photos plus tard. » et code de sortie 1.

- [ ] **Step 6: Verify on the real database**

Run: `pnpm --filter api db:seed && pnpm --filter api spots:photos`
Expected: « 20 lieux publiés » (ou la liste des lieux restés sans photo) ; `GET /spots` connecté renvoie 20 lieux avec des `coverUrl` qui répondent 200.

- [ ] **Step 7: README** — section « Découvrir le Souss » (onglet, page d'un lieu, excursion, onglet admin Lieux, crédits des photos), ligne `pnpm --filter api spots:photos` dans le tableau des commandes, note sous le diagramme d'états : « Pendant une excursion, `IN_PROGRESS` couvre l'aller, l'attente sur place et le retour. »

- [ ] **Step 8: Commit** — « Vingt lieux de démonstration avec leurs photos Wikimedia Commons créditées, et documentation de Découvrir le Souss. »

### Task 9: App — aller-retour dans l'écran Demander

**Files:**
- Modify: `apps/mobile/src/app/client/index.tsx`, `apps/mobile/src/components/pickers.tsx` (`ReturnField`), `apps/mobile/src/components/departure-picker.tsx` (prop `latest?: Date`), `apps/mobile/src/hooks/api-hooks.ts` (`useQuote` accepte `tripType`), `apps/mobile/src/lib/format.ts` (`formatOnSite`)

**Interfaces:**
- Consumes : tâche 1 (`TripType`, `returnWindow`, `defaultReturnAt`), tâche 2 (`QuoteDto.totalKm`, `durationMin`).
- Produces :
  - Paramètres de route lus par `client/index.tsx`, une seule fois par valeur de `nonce` : `{ originLabel, originLat, originLng, destLabel, destLat, destLng, trip: 'ONE_WAY' | 'ROUND_TRIP', nonce }` (toutes des chaînes, comme le veut `expo-router`). Utilisés par la tâche 11.
  - `ReturnField({ value, onChange, departureAt, durationMin }: { value: Date; onChange: (d: Date) => void; departureAt: Date; durationMin: number })` : libellé « Retour », sous-texte `formatOnSite(...)`, sélecteur borné à `returnWindow`.
  - `formatOnSite(min: number): string` → « 45 min sur place », « 1 h 30 sur place », « 7 h sur place ».

- [ ] **Step 1:** Contrôle `Segmented` « Aller simple » / « Aller-retour » sous la destination. En aller-retour : `ReturnField` sous le départ (valeur initiale `defaultReturnAt`) ; changer le départ garde le même temps sur place, ramené dans la fenêtre ; texte sous le prix : `${formatKm(totalKm)} aller et retour : …` puis « Le conducteur vous attend ou revient vous chercher : proposer plus l’aide à accepter. » ; `returnAt` et `tripType` envoyés à `POST /requests`.
- [ ] **Step 2:** Lecture des paramètres de route (départ, destination, type de trajet) à chaque nouveau `nonce`.
- [ ] **Step 3: Verify**

Run: `pnpm build:shared && pnpm --filter mobile typecheck && pnpm --filter mobile lint`
Expected: aucune erreur.
Puis, API lancée, sur le web (`pnpm --filter mobile web`) avec un compte client de démonstration : un aller-retour Agadir → Paradise Valley affiche un minimum égal au double du trajet simple arrondi comme dans la tâche 1, la publication réussit, un retour trop tôt affiche le message de l'API sous le formulaire.

- [ ] **Step 4: Commit** — « Écran Demander : choix aller simple ou aller-retour, heure de retour et prix minimum sur les deux trajets. »

### Task 10: App — étapes de l'excursion, fil conducteur et rappels

**Files:**
- Modify: `apps/mobile/src/app/request/[id].tsx`, `apps/mobile/src/components/ride.tsx` (`RequestCard`), `apps/mobile/src/app/driver/index.tsx`, `apps/mobile/src/app/driver/_layout.tsx`, `apps/mobile/src/providers/realtime.tsx`, `apps/mobile/src/components/message-banner.tsx`, `apps/mobile/src/providers/notifications.tsx`

**Interfaces:**
- Consumes : tâche 1 (`excursionStep`, `busyWindow`, `SocketEvent.RETURN_REMINDER`, `ReturnReminderDto`), tâche 3 (routes `arrive` et `return`), tâche 9 (`formatOnSite`).
- Produces : `useReturnReminder(): { reminder: ReturnReminderDto | null; dismiss: () => void }` (contexte du `RealtimeProvider`, sur le modèle de `useIncomingMessage`).

- [ ] **Step 1: Écran de la course.** Pour une excursion `IN_PROGRESS`, la carte du conducteur suit le tableau « Pendant l'excursion » de la spec : `outbound` → « Arrivé sur place » ; `atSpot` → « Retour prévu à 16:00 », bouton « Repartir avec le client », lien « Le client ne rentre pas avec vous ? Terminer ici » (confirmation avec `lib/confirm.ts`, puis `complete`) ; `return` → « Terminer la course ». Côté client : « En route vers ${destination} », « Sur place, retour prévu à 16:00 », « Sur le retour ». Le résumé de la course affiche « Aller-retour, retour à 16:00 ».
- [ ] **Step 2: Listes.** `RequestCard` affiche pour une excursion « Aller-retour, retour à 16:00 (7 h sur place) » (temps sur place depuis `departureAt + durationMin`). `driver/index.tsx` : si une excursion du conducteur est `IN_PROGRESS`, bandeau en haut du fil « Excursion en cours jusqu’à ${heure de busyWindow(r).end} : les demandes reprennent après. »
- [ ] **Step 3: Partage de position.** `driver/_layout.tsx` choisit la course `IN_PROGRESS` du conducteur, sinon sa course `MATCHED` au départ le plus proche.
- [ ] **Step 4: Rappels.** `RealtimeProvider` écoute `SocketEvent.RETURN_REMINDER` ; le bandeau (même présentation que `MessageBanner`, composant commun extrait) affiche le texte et ouvre `/request/${requestId}`. `notifications.tsx` : `data.type === 'request'` → `router.push('/request/' + requestId)`.
- [ ] **Step 5: Verify**

Run: `pnpm --filter mobile typecheck && pnpm --filter mobile lint`
Expected: aucune erreur.
Puis sur le web, avec deux navigateurs (client et conducteur de démonstration) : publier une excursion, l'accepter, démarrer, « Arrivé sur place », vérifier que le client ne voit pas la position, « Repartir avec le client », « Terminer la course », confirmer. Pour le rappel : avancer `returnAt` en base à dans 40 min et attendre le passage de la boucle (ou redémarrer l'API) ; le bandeau apparaît chez le conducteur.

- [ ] **Step 6: Commit** — « Excursion dans l'app : étapes pour le conducteur et le client, mention aller-retour dans les listes, bandeau de rappel du retour. »

### Task 11: App — onglet Découvrir et page d'un lieu

**Files:**
- Create: `apps/mobile/src/app/client/discover.tsx`, `apps/mobile/src/app/spot/[id].tsx`, `apps/mobile/src/components/spot-card.tsx`
- Modify: `apps/mobile/src/app/client/_layout.tsx`, `apps/mobile/src/hooks/api-hooks.ts`

**Interfaces:**
- Consumes : tâche 6 (`SpotListDto`, `SpotDetailDto`, routes), tâche 9 (paramètres de route de Demander).
- Produces : `useSpots(q: { lat?: number; lng?: number; sort: 'popular' | 'near' })`, `useSpot(id: string, origin: { lat: number; lng: number } | null)`.

- [ ] **Step 1: Onglet.** `{ name: 'discover', title: 'Découvrir', icon: 'compass', sf: { default: 'safari', selected: 'safari.fill' } }` entre `index` et `requests`.
- [ ] **Step 2: Fil.** En-tête « Découvrir le Souss » ; ligne « Depuis ${adresse} » (position par `useCurrentLocation` à l'ouverture, adresse par `/geo/reverse`), ou « Depuis Agadir (centre) » si `origin.isDefault` ; un appui ouvre un `PlaceField` pour choisir un autre départ. `Segmented` « Populaires » / « Près de moi ». `SpotCard` selon la maquette A validée (`.superpowers/brainstorm/…/discover-layout-v3.html`) : photo `coverUrl` (préfixée par `API_URL`) arrondie `radius.lg`, dégradé indigo en bas, nom en Uber Move Bold blanc 30 px, ville dessous ; sous la photo « 37 km, 50 min de route » (« environ 37 km » si `distanceSource === 'estimate'`) et `dès` + `Price size="sm"`. Tirer pour recharger ; erreur → « Les lieux n’ont pas pu être chargés. » et bouton « Réessayer ».
- [ ] **Step 3: Page d'un lieu.** Photos 1600 px en `ScrollView` horizontal `pagingEnabled` avec `expo-image`, compteur « 1 / 5 », bouton retour ; nom, « ${city}, ${province} » ; deux lignes icône + texte (`car-outline` : « 37 km de vous, environ 50 min de route » ; `people-outline` : `crowdNote`) ; description ; crédit de la photo affichée ; barre fixe : `Segmented` (aller-retour présélectionné), prix minimum de l'option, mention « minimum, aller et retour » ou « minimum, aller simple », bouton « Y aller » qui appelle `router.navigate({ pathname: '/client', params: { originLabel, originLat, originLng, destLabel: \`${name}, ${city}\`, destLat, destLng, trip, nonce: String(Date.now()) } })`, avec l'origine renvoyée par l'API.
- [ ] **Step 4: Verify**

Run: `pnpm --filter mobile typecheck && pnpm --filter mobile lint`
Expected: aucune erreur.
Puis sur le web et dans Expo Go, après la tâche 8 : les 20 lieux s'affichent avec leur photo ; « Près de moi » change l'ordre ; position refusée → « Depuis Agadir (centre) » ; « Y aller » ouvre Demander rempli, avec le même prix minimum que la carte. Capture d'écran du fil et d'une page de lieu.

- [ ] **Step 5: Commit** — « Onglet Découvrir le Souss : lieux en photos avec distance et prix minimum, page d'un lieu et bouton Y aller vers l'écran Demander. »

### Task 12: App — onglet admin Lieux

**Files:**
- Create: `apps/mobile/src/app/admin/spots.tsx`, `apps/mobile/src/app/admin-spot/[id].tsx` (hors des onglets, comme `driver-wallet/[id].tsx`)
- Modify: `apps/mobile/src/app/admin/_layout.tsx`, `apps/mobile/src/hooks/api-hooks.ts`, `apps/mobile/src/lib/license-photos.ts` (`appendJpeg` accepte un nom de champ `string`)

**Interfaces:**
- Consumes : tâche 7 (routes admin, `AdminSpotDto`, `spotInputSchema`, `SOUSS_PROVINCES`).
- Produces : `useAdminSpots()`, `useAdminSpot(id)` et les mutations (création, modification, suppression, ordre, photos), qui invalident `['admin-spots']` et `['spots']`.

- [ ] **Step 1: Onglet** `{ name: 'spots', title: 'Lieux', icon: 'images', sf: { default: 'photo.on.rectangle', selected: 'photo.on.rectangle.fill' } }` après `settings`.
- [ ] **Step 2: Liste** : couverture, nom, ville, interrupteur « Publié » (message de l'API affiché en cas de refus), flèches haut / bas (`PUT /admin/spots/order` avec la liste complète), bouton « Ajouter un lieu » → `/admin-spot/new`.
- [ ] **Step 3: Fiche** : champs validés avec `spotInputSchema` (erreurs sous chaque champ via `lib/form.ts`), province en `Segmented` ou liste, position avec `PlaceField`, photos (ajout appareil photo ou galerie via `expo-image-picker` + `preparePhoto`, crédit, retrait, flèches pour l'ordre ; la première est la couverture), « Supprimer le lieu » avec confirmation.
- [ ] **Step 4: Verify** — `pnpm --filter mobile typecheck && pnpm --filter mobile lint` sans erreur ; sur le web avec le compte admin : créer un lieu, refus hors région (position à Sidi Ifni), refus de publier sans photo, ajout d'une photo, publication, changement d'ordre visible dans l'onglet Découvrir d'un client.
- [ ] **Step 5: Commit** — « Onglet admin Lieux : liste ordonnée, publication, fiche d'un lieu et gestion de ses photos. »

### Task 13: Vérification d'ensemble

- [ ] **Step 1:** `pnpm build:shared && pnpm test && pnpm --filter api test:e2e && pnpm typecheck && pnpm --filter api lint && pnpm --filter mobile lint` → tout passe.
- [ ] **Step 2:** Parcours complet dans Expo Go sur un téléphone (`pnpm mobile`) : Découvrir → lieu → Y aller → publication d'une excursion → acceptation par un conducteur → étapes → confirmation ; vérifier que le conducteur ne voit plus les demandes qui chevauchent son excursion.
- [ ] **Step 3:** Relire la spec section par section et noter dans le résumé final ce qui n'a pas pu être vérifié (en particulier le push, qui demande un projet EAS).
