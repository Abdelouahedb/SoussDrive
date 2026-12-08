import { type INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { minPriceFor, SocketEvent, splitFare, type OfferDto, type PricingSettings } from '@soussdrive/shared';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import type { Prisma, RequestStatus } from '../src/generated/prisma/client.js';
import { RoutingService } from '../src/pricing/routing.service.js';
import { SettingsService } from '../src/pricing/settings.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { RealtimeService } from '../src/realtime/realtime.service.js';
import { ExpiryService } from '../src/requests/expiry.service.js';
import { LifecycleService } from '../src/requests/lifecycle.service.js';

/**
 * Excursions aller-retour, contre une vraie base PostgreSQL (docker compose up -d db).
 * Les aides `ride`, `excursion` et `settings` sont réutilisées par les tests suivants du fichier.
 */
describe('Excursions aller-retour (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let settings: PricingSettings;
  const run = Date.now().toString().slice(-7);
  const phone = (n: number) => `+2127${run.slice(-6)}6${n}`;
  const createdUsers: string[] = [];
  type Account = { accessToken: string; user: { id: string } };
  let client: Account, other: Account, a: Account, b: Account, d1: Account, d2: Account;

  const http = () => request(app.getHttpServer());
  const auth = (t: { accessToken: string }) => ({ Authorization: `Bearer ${t.accessToken}` });

  const register = async (role: 'CLIENT' | 'DRIVER', n: number, vehicle?: object) => {
    const res = await http()
      .post('/auth/register')
      .send({ fullName: `Test ${role} ${n}`, phone: phone(n), password: 'motdepasse1', role, vehicle })
      .expect(201);
    createdUsers.push(res.body.user.id);
    return res.body as Account;
  };

  /** Supprime toutes les courses des comptes du fichier, avec leurs lignes dépendantes. */
  const resetRides = async () => {
    const where = { OR: [{ clientId: { in: createdUsers } }, { driverId: { in: createdUsers } }] };
    const ids = (await prisma.rideRequest.findMany({ where, select: { id: true } })).map((r) => r.id);
    const commissions = (await prisma.commission.findMany({ where: { requestId: { in: ids } }, select: { id: true } })).map((c) => c.id);
    await prisma.walletEntry.deleteMany({ where: { commissionId: { in: commissions } } });
    await prisma.commission.deleteMany({ where: { requestId: { in: ids } } });
    await prisma.review.deleteMany({ where: { requestId: { in: ids } } });
    await prisma.message.deleteMany({ where: { requestId: { in: ids } } });
    await prisma.rideRequest.updateMany({ where: { id: { in: ids } }, data: { acceptedOfferId: null } });
    await prisma.rideRequest.deleteMany({ where: { id: { in: ids } } });
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = app.get(PrismaService);
    settings = await app.get(SettingsService).get();

    client = await register('CLIENT', 1);
    other = await register('CLIENT', 2);
    a = await register('CLIENT', 3);
    b = await register('CLIENT', 4);
    d1 = await register('DRIVER', 5, { type: 'CAR', model: 'Dacia Sandero', plate: '1-A-40', seats: 4 });
    d2 = await register('DRIVER', 6, { type: 'CAR', model: 'Peugeot 208', plate: '2-A-40', seats: 4 });
    for (const d of [d1, d2]) {
      await prisma.driverProfile.update({
        where: { userId: d.user.id },
        data: { licenseStatus: 'APPROVED', balanceCentimes: 10_000 },
      });
    }
  });

  afterEach(resetRides);

  afterAll(async () => {
    await resetRides();
    await prisma.walletEntry.deleteMany({ where: { driverId: { in: createdUsers } } });
    await prisma.user.deleteMany({ where: { id: { in: createdUsers } } });
    await app.close();
  });

  const inHours = (h: number) => new Date(Date.now() + h * 3_600_000);

  const ride = (clientId: string, status: RequestStatus, departureAt: Date, extra: Partial<Prisma.RideRequestUncheckedCreateInput> = {}) =>
    prisma.rideRequest.create({
      data: {
        clientRequestId: randomUUID(),
        clientId,
        originLabel: 'Agadir',
        originLat: 30.42,
        originLng: -9.59,
        destLabel: 'Inezgane',
        destLat: 30.35,
        destLng: -9.54,
        departureAt,
        vehicleType: 'CAR',
        seats: 1,
        distanceKm: 12,
        minPriceMad: 20,
        priceMad: 30,
        status,
        ...extra,
      },
    });

  const excursion = (extra: Partial<Prisma.RideRequestUncheckedCreateInput> = {}) =>
    ride(client.user.id, 'OPEN', inHours(1), {
      tripType: 'ROUND_TRIP',
      originLabel: 'Agadir, Talborjt',
      originLat: 30.4249,
      originLng: -9.5995,
      destLabel: 'Paradise Valley, Aourir',
      destLat: 30.5894,
      destLng: -9.5228,
      returnAt: inHours(6),
      durationMin: 48,
      distanceKm: 37,
      minPriceMad: 72,
      priceMad: 80,
      ...extra,
    });

  it('publie un aller-retour dans la fenêtre de retour', async () => {
    const trip = {
      origin: { label: 'Agadir, Talborjt', lat: 30.4249, lng: -9.5995 },
      destination: { label: 'Paradise Valley, Aourir', lat: 30.5894, lng: -9.5228 },
      vehicleType: 'CAR',
    };
    const one = await http().post('/pricing/quote').set(auth(client)).send(trip).expect(200);
    const q = await http().post('/pricing/quote').set(auth(client)).send({ ...trip, tripType: 'ROUND_TRIP' }).expect(200);
    expect(q.body.distanceKm).toBe(one.body.distanceKm);
    expect(q.body.totalKm).toBeCloseTo(one.body.distanceKm * 2, 2);
    expect(q.body.minPriceMad).toBe(minPriceFor(one.body.distanceKm, 'ROUND_TRIP', 'CAR', settings).minPriceMad);

    const dep = new Date(Date.now() + 7_200_000);
    const min = (m: number) => new Date(dep.getTime() + m * 60_000).toISOString();
    const body = (returnAt?: string) => ({
      ...trip,
      tripType: 'ROUND_TRIP',
      clientRequestId: randomUUID(),
      departureAt: dep.toISOString(),
      seats: 2,
      priceMad: q.body.minPriceMad,
      returnAt,
    });
    const early = await http().post('/requests').set(auth(client)).send(body(min(q.body.durationMin + 29))).expect(400);
    expect(early.body.message).toMatch(/^Le retour doit être au plus tôt à \d\d:\d\d/);
    const late = await http().post('/requests').set(auth(client)).send(body(min(841))).expect(400);
    expect(late.body.message).toMatch(/^Le retour doit avoir lieu au plus tard 14 h après le départ/);
    await http().post('/requests').set(auth(client)).send({ ...body(), returnAt: undefined }).expect(400);
    await http().post('/requests').set(auth(client)).send({ ...body(min(300)), priceMad: q.body.minPriceMad - 1 }).expect(400);

    const ok = await http().post('/requests').set(auth(client)).send(body(min(q.body.durationMin + 30))).expect(201);
    expect(ok.body).toMatchObject({
      tripType: 'ROUND_TRIP',
      distanceKm: one.body.distanceKm,
      minPriceMad: q.body.minPriceMad,
      durationMin: q.body.durationMin,
      arrivedAt: null,
      returnStartedAt: null,
    });
    await http().post('/requests').set(auth(client)).send(body(min(840))).expect(201);
  });

  it('déroule une excursion de bout en bout', async () => {
    const trip = {
      origin: { label: 'Agadir, Talborjt', lat: 30.4249, lng: -9.5995 },
      destination: { label: 'Paradise Valley, Aourir', lat: 30.5894, lng: -9.5228 },
      vehicleType: 'CAR',
      tripType: 'ROUND_TRIP',
    };
    const q = await http().post('/pricing/quote').set(auth(client)).send(trip).expect(200);
    const dep = inHours(0.5);
    const price = q.body.minPriceMad as number;
    const created = await http()
      .post('/requests')
      .set(auth(client))
      .send({
        ...trip,
        clientRequestId: randomUUID(),
        departureAt: dep.toISOString(),
        seats: 2,
        priceMad: price,
        returnAt: new Date(dep.getTime() + (q.body.durationMin + 30) * 60_000).toISOString(),
      })
      .expect(201);
    const id = created.body.id as string;
    const offer = await http().post(`/requests/${id}/offers`).set(auth(d1)).send({ priceMad: price }).expect(201);
    await http().post(`/offers/${offer.body.id}/accept`).set(auth(client)).expect(204);
    await http().post(`/requests/${id}/start`).set(auth(d1)).expect(204);

    await http().post(`/requests/${id}/arrive`).set(auth(d1)).expect(204);
    await http().post(`/requests/${id}/arrive`).set(auth(d1)).expect(409);
    const first = await prisma.rideRequest.findUniqueOrThrow({ where: { id } });
    expect(first.arrivedAt).not.toBeNull();
    await http().post(`/requests/${id}/return`).set(auth(d1)).expect(204);
    await http().post(`/requests/${id}/return`).set(auth(d1)).expect(409);
    const again = await prisma.rideRequest.findUniqueOrThrow({ where: { id } });
    expect(again.arrivedAt).toEqual(first.arrivedAt);
    expect(again.returnStartedAt).not.toBeNull();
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
    const exc = await excursion({
      driverId: d1.user.id,
      status: 'IN_PROGRESS',
      arrivedAt: new Date(),
      returnAt: inHours(2),
      driverLat: 30.59,
      driverLng: -9.52,
      driverLocatedAt: new Date(),
    });
    expect((await http().get(`/requests/${exc.id}`).set(auth(client))).body.driverLocation).toBeNull();
    expect((await http().get(`/requests/${exc.id}`).set(auth(d1))).body.driverLocation.target).toBe('returnPickup');
    await prisma.rideRequest.update({ where: { id: exc.id }, data: { returnAt: inHours(0.4) } });
    expect((await http().get(`/requests/${exc.id}`).set(auth(client))).body.driverLocation.target).toBe('returnPickup');
  });

  it('n’envoie pas la position au client par Socket.IO pendant l’attente, ni ne la fait calculer par OSRM', async () => {
    const exc = await excursion({ driverId: d1.user.id, status: 'IN_PROGRESS', arrivedAt: new Date(), returnAt: inHours(2) });
    const spy = vi.spyOn(app.get(RealtimeService), 'toUsers');
    const osrm = vi.spyOn(app.get(RoutingService), 'route');
    const lifecycle = app.get(LifecycleService);
    await lifecycle.updateDriverLocation(exc.id, d1.user.id, { lat: 30.5, lng: -9.6 });
    const sent = spy.mock.calls.filter(([, ev]) => ev === SocketEvent.DRIVER_LOCATION);
    expect(sent).toHaveLength(1);
    expect(sent[0]![0]).not.toContain(client.user.id);
    expect(osrm).not.toHaveBeenCalled();
    // Le conducteur garde une distance (estimée) jusqu'au lieu.
    expect((await prisma.rideRequest.findUniqueOrThrow({ where: { id: exc.id } })).driverDistanceKm).toBeGreaterThan(0);

    // 30 min avant le retour, la position redevient visible et la distance passe de nouveau par la route.
    await prisma.rideRequest.update({ where: { id: exc.id }, data: { returnAt: inHours(0.4), driverLocatedAt: null } });
    await lifecycle.updateDriverLocation(exc.id, d1.user.id, { lat: 30.5, lng: -9.6 });
    expect(osrm).toHaveBeenCalledTimes(1);
    spy.mockRestore();
    osrm.mockRestore();
  });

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
    await excursion({ driverId: d2.user.id, status: 'IN_PROGRESS', arrivedAt: now, returnStartedAt: now,
      returnAt: new Date(now.getTime() + 10 * 60_000) });
    expect((await expiry.run(now)).reminders).toBe(0);
    spy.mockRestore();
  });

  it('n’envoie pas de rappel pour une heure de retour déjà passée', async () => {
    // L'API était arrêtée pendant l'heure des rappels : à la reprise, le retour aurait dû avoir lieu il y a 1 h.
    const exc = await excursion({ driverId: d1.user.id, status: 'IN_PROGRESS', departureAt: inHours(-4),
      arrivedAt: inHours(-3), returnAt: inHours(-1) });
    const spy = vi.spyOn(app.get(RealtimeService), 'toUsers');
    await app.get(ExpiryService).run(new Date());
    expect(spy.mock.calls.filter(([, ev, p]) => ev === SocketEvent.RETURN_REMINDER && (p as { requestId: string }).requestId === exc.id)).toEqual([]);
    const after = await prisma.rideRequest.findUniqueOrThrow({ where: { id: exc.id } });
    expect([after.driverReminderSentAt, after.clientReminderSentAt]).toEqual([null, null]);
    spy.mockRestore();
  });

  describe('Disponibilité du conducteur', () => {
    it('bloque les courses qui chevauchent une excursion acceptée', async () => {
      await excursion({ driverId: d1.user.id, status: 'MATCHED', departureAt: inHours(3), returnAt: inHours(9), durationMin: 50 });
      const during = await ride(other.user.id, 'OPEN', inHours(5));
      const res = await http().post(`/requests/${during.id}/offers`).set(auth(d1)).send({ priceMad: 30 }).expect(409);
      expect(res.body.message).toMatch(/^Vous avez une excursion de \d\d:\d\d à \d\d:\d\d/);
      const after = await ride(other.user.id, 'OPEN', inHours(11));
      await http().post(`/requests/${after.id}/offers`).set(auth(d1)).send({ priceMad: 30 }).expect(201);
      const feed = await http().get('/requests/feed').set(auth(d1)).expect(200);
      expect(feed.body.map((r: { id: string }) => r.id)).not.toContain(during.id);
      expect(feed.body.map((r: { id: string }) => r.id)).toContain(after.id);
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
      const e = await excursion({ clientId: a.user.id, status: 'OPEN', departureAt: inHours(3), returnAt: inHours(9), durationMin: 50 });
      const c = await ride(b.user.id, 'OPEN', inHours(5));
      const offerOnE = await http().post(`/requests/${e.id}/offers`).set(auth(d1)).send({ priceMad: 200 }).expect(201);
      const offerOnC = await http().post(`/requests/${c.id}/offers`).set(auth(d1)).send({ priceMad: 30 }).expect(201);
      const results = await Promise.allSettled([
        http().post(`/offers/${offerOnE.body.id}/accept`).set(auth(a)),
        http().post(`/offers/${offerOnC.body.id}/accept`).set(auth(b)),
      ]);
      const codes = results.map((r) => (r.status === 'fulfilled' ? r.value.status : 0)).sort((x, y) => x - y);
      expect(codes).toEqual([204, 409]);
    });

    it('marque indisponible l’offre d’un conducteur pris entre-temps, puis la rend acceptable', async () => {
      const e = await excursion({ clientId: a.user.id, status: 'OPEN', departureAt: inHours(3), returnAt: inHours(9), durationMin: 50 });
      const c = await ride(b.user.id, 'OPEN', inHours(5));
      const offerOnE = await http().post(`/requests/${e.id}/offers`).set(auth(d1)).send({ priceMad: 200 }).expect(201);
      const offerOnC = await http().post(`/requests/${c.id}/offers`).set(auth(d1)).send({ priceMad: 30 }).expect(201);
      await http().post(`/requests/${c.id}/offers`).set(auth(d2)).send({ priceMad: 35 }).expect(201);
      const unavailable = async () => {
        const list = await http().get(`/requests/${c.id}/offers`).set(auth(b)).expect(200);
        return Object.fromEntries(list.body.map((o: OfferDto) => [o.driver.id, o.driverUnavailable]));
      };
      expect(await unavailable()).toEqual({ [d1.user.id]: false, [d2.user.id]: false });

      await http().post(`/offers/${offerOnE.body.id}/accept`).set(auth(a)).expect(204);
      expect(await unavailable()).toEqual({ [d1.user.id]: true, [d2.user.id]: false });
      const res = await http().post(`/offers/${offerOnC.body.id}/accept`).set(auth(b)).expect(409);
      expect(res.body.message).toBe('Ce conducteur n’est plus disponible à cette heure-là. Choisissez une autre offre.');

      // L'excursion annulée, le conducteur redevient disponible et son offre peut être acceptée.
      await http().post(`/requests/${e.id}/cancel`).set(auth(a)).expect(200);
      expect(await unavailable()).toEqual({ [d1.user.id]: false, [d2.user.id]: false });
      await http().post(`/offers/${offerOnC.body.id}/accept`).set(auth(b)).expect(204);
    });

    it('refuse de démarrer pendant une autre excursion en cours, puis libère le conducteur', async () => {
      const exc = await excursion({ driverId: d1.user.id, status: 'IN_PROGRESS', departureAt: inHours(-1), returnAt: inHours(0.5) });
      const next = await ride(other.user.id, 'MATCHED', inHours(0.2), { driverId: d1.user.id });
      const res = await http().post(`/requests/${next.id}/start`).set(auth(d1)).expect(409);
      expect(res.body.message).toBe('Terminez d’abord votre excursion en cours.');
      await http().post(`/requests/${exc.id}/complete`).set(auth(d1)).expect(204);
      await http().post(`/requests/${next.id}/start`).set(auth(d1)).expect(204);
    });
  });
});
