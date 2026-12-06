import { type INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { minPriceFor, SocketEvent, splitFare, type PricingSettings } from '@soussdrive/shared';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import type { Prisma, RequestStatus } from '../src/generated/prisma/client.js';
import { SettingsService } from '../src/pricing/settings.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { RealtimeService } from '../src/realtime/realtime.service.js';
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
  const phone = (n: number) => `+2127${run}${n}`.slice(0, 13);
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

  it('n’envoie pas la position au client par Socket.IO pendant l’attente', async () => {
    const exc = await excursion({ driverId: d1.user.id, status: 'IN_PROGRESS', arrivedAt: new Date(), returnAt: inHours(2) });
    const spy = vi.spyOn(app.get(RealtimeService), 'toUsers');
    await app.get(LifecycleService).updateDriverLocation(exc.id, d1.user.id, { lat: 30.5, lng: -9.6 });
    const sent = spy.mock.calls.filter(([, ev]) => ev === SocketEvent.DRIVER_LOCATION);
    expect(sent).toHaveLength(1);
    expect(sent[0]![0]).not.toContain(client.user.id);
    spy.mockRestore();
  });
});
