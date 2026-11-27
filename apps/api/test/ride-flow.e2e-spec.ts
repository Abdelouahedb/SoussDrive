import { type INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

/**
 * Parcours complet de la réunion, contre une vraie base PostgreSQL (docker compose up -d db) :
 * publication → offres / contre-offre → acceptation → démarrage → fin → confirmation → notes → commission.
 */
describe('Parcours d’une course (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const run = Date.now().toString().slice(-7);
  const phone = (n: number) => `+2126${run}${n}`.slice(0, 13);
  const createdUsers: string[] = [];

  const register = async (role: 'CLIENT' | 'DRIVER', n: number, vehicle?: object) => {
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ fullName: `Test ${role} ${n}`, phone: phone(n), password: 'motdepasse1', role, vehicle })
      .expect(201);
    createdUsers.push(res.body.user.id);
    return res.body as { accessToken: string; user: { id: string } };
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    const reqs = await prisma.rideRequest.findMany({ where: { clientId: { in: createdUsers } }, select: { id: true } });
    const ids = reqs.map((r) => r.id);
    await prisma.commission.deleteMany({ where: { requestId: { in: ids } } });
    await prisma.review.deleteMany({ where: { requestId: { in: ids } } });
    await prisma.rideRequest.updateMany({ where: { id: { in: ids } }, data: { acceptedOfferId: null } });
    await prisma.rideRequest.deleteMany({ where: { id: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: createdUsers } } });
    await app.close();
  });

  it('déroule une course de bout en bout', async () => {
    const http = () => request(app.getHttpServer());
    const client = await register('CLIENT', 1);
    const d1 = await register('DRIVER', 2, { type: 'CAR', model: 'Dacia Sandero', plate: '1-A-40', seats: 4 });
    const d2 = await register('DRIVER', 3, { type: 'CAR', model: 'Peugeot 208', plate: '2-A-40', seats: 4 });
    const auth = (t: { accessToken: string }) => ({ Authorization: `Bearer ${t.accessToken}` });

    const trip = {
      origin: { label: 'Agadir', lat: 30.4278, lng: -9.5981 },
      destination: { label: 'Taroudant', lat: 30.4703, lng: -8.877 },
      vehicleType: 'CAR',
    };
    const quote = await http().post('/pricing/quote').set(auth(client)).send(trip).expect(200);
    expect(quote.body.minPriceMad).toBeGreaterThan(0);

    // Un prix sous le minimum est refusé.
    const base = { ...trip, departureAt: new Date(Date.now() + 7_200_000).toISOString(), seats: 2 };
    await http()
      .post('/requests')
      .set(auth(client))
      .send({ ...base, clientRequestId: randomUUID(), priceMad: quote.body.minPriceMad - 1 })
      .expect(400);

    // Hors de la région Souss-Massa (Marrakech), la demande est refusée.
    const outside = await http()
      .post('/requests')
      .set(auth(client))
      .send({
        ...base,
        origin: { label: 'Marrakech', lat: 31.6295, lng: -7.9811 },
        clientRequestId: randomUUID(),
        priceMad: 500,
      })
      .expect(400);
    expect(outside.body.message).toMatch(/Souss-Massa/);
    // Ouarzazate est dans le rectangle de la région mais pas dans Souss-Massa : refusé aussi.
    await http()
      .post('/requests')
      .set(auth(client))
      .send({ ...base, destination: { label: 'Ouarzazate', lat: 30.92, lng: -6.9 }, clientRequestId: randomUUID(), priceMad: 500 })
      .expect(400);

    // Deux clics sur « Publier » ne créent qu'une demande.
    const clientRequestId = randomUUID();
    const body = { ...base, clientRequestId, priceMad: quote.body.minPriceMad + 5 };
    const r1 = await http().post('/requests').set(auth(client)).send(body).expect(201);
    const r2 = await http().post('/requests').set(auth(client)).send(body).expect(201);
    expect(r2.body.id).toBe(r1.body.id);
    const id = r1.body.id as string;

    // Un conducteur au permis non vérifié ne peut pas répondre.
    await http().post(`/requests/${id}/offers`).set(auth(d1)).send({ priceMad: body.priceMad }).expect(403);
    await prisma.driverProfile.updateMany({ where: { userId: { in: [d1.user.id, d2.user.id] } }, data: { licenseStatus: 'APPROVED' } });

    // La demande apparaît dans le fil du conducteur.
    const feed = await http().get('/requests/feed').set(auth(d1)).expect(200);
    expect(feed.body.some((r: { id: string }) => r.id === id)).toBe(true);

    // Avec sa position (Inezgane), le conducteur voit la distance jusqu'au client.
    const near = await http().get('/requests/feed?lat=30.3553&lng=-9.5368&sort=distance').set(auth(d1)).expect(200);
    const mine = near.body.find((r: { id: string }) => r.id === id);
    expect(mine.pickupDistanceKm).toBeGreaterThan(0);
    expect(mine.pickupDistanceKm).toBeLessThan(40);

    // Un conducteur ne peut pas proposer moins ; il accepte tel quel ou propose plus.
    await http().post(`/requests/${id}/offers`).set(auth(d1)).send({ priceMad: body.priceMad - 1 }).expect(400);
    const o1 = await http().post(`/requests/${id}/offers`).set(auth(d1)).send({ priceMad: body.priceMad }).expect(201);
    const o2 = await http()
      .post(`/requests/${id}/offers`)
      .set(auth(d2))
      .send({ priceMad: body.priceMad + 20, message: 'Je pars à l’heure.' })
      .expect(201);

    const offers = await http().get(`/requests/${id}/offers`).set(auth(client)).expect(200);
    expect(offers.body).toHaveLength(2);

    // Pas de contact avant l'acceptation : la messagerie est fermée.
    await http().post(`/requests/${id}/messages`).set(auth(client)).send({ body: 'Salut' }).expect(409);

    // Deux acceptations simultanées : une seule réussit.
    const [a, b] = await Promise.all([
      http().post(`/offers/${o1.body.id}/accept`).set(auth(client)),
      http().post(`/offers/${o2.body.id}/accept`).set(auth(client)),
    ]);
    expect([a.status, b.status].sort()).toEqual([204, 409]);
    const winner = a.status === 204 ? d1 : d2;
    const winnerPrice = a.status === 204 ? o1.body.priceMad : o2.body.priceMad;

    const matched = await http().get(`/requests/${id}`).set(auth(client)).expect(200);
    expect(matched.body.status).toBe('MATCHED');
    expect(matched.body.driver.id).toBe(winner.user.id);
    expect(matched.body.counterpartPhone).toMatch(/^\+212/);

    // Messagerie ouverte entre le client et le conducteur choisi.
    await http().post(`/requests/${id}/messages`).set(auth(client)).send({ body: 'Je suis devant la fac.' }).expect(201);
    const msgs = await http().get(`/requests/${id}/messages`).set(auth(winner)).expect(200);
    expect(msgs.body).toHaveLength(1);

    // Le conducteur partage sa position : le client voit sa distance jusqu'au point de départ.
    await http().post(`/requests/${id}/location`).set(auth(winner)).send({ lat: 30.4, lng: -9.56 }).expect(204);
    const tracked = await http().get(`/requests/${id}`).set(auth(client)).expect(200);
    expect(tracked.body.driverLocation).toMatchObject({ lat: 30.4, lng: -9.56, target: 'pickup' });
    expect(tracked.body.driverLocation.distanceKm).toBeGreaterThan(0);
    // Un autre conducteur ne peut pas envoyer de position pour cette course.
    const loser = winner === d1 ? d2 : d1;
    await http().post(`/requests/${id}/location`).set(auth(loser)).send({ lat: 30.4, lng: -9.56 }).expect(404);

    // On ne peut pas terminer avant d'avoir démarré, ni confirmer avant la fin.
    await http().post(`/requests/${id}/complete`).set(auth(winner)).expect(409);
    await http().post(`/requests/${id}/start`).set(auth(winner)).expect(204);
    await http().post(`/requests/${id}/confirm`).set(auth(client)).expect(409);
    await http().post(`/requests/${id}/complete`).set(auth(winner)).expect(204);
    await http().post(`/requests/${id}/confirm`).set(auth(client)).expect(204);
    // Plus de position conservée une fois la course finie.
    const done = await http().get(`/requests/${id}`).set(auth(client)).expect(200);
    expect(done.body.driverLocation).toBeNull();

    // Notation mutuelle, une seule fois.
    await http().post(`/requests/${id}/review`).set(auth(client)).send({ stars: 5, comment: 'Ponctuel.' }).expect(204);
    await http().post(`/requests/${id}/review`).set(auth(client)).send({ stars: 4 }).expect(409);
    await http().post(`/requests/${id}/review`).set(auth(winner)).send({ stars: 4 }).expect(204);
    const profile = await http().get(`/users/${winner.user.id}`).set(auth(client)).expect(200);
    expect(profile.body.ratingAvg).toBe(5);

    // Commission SoussDrive enregistrée et gains du conducteur.
    const commission = await prisma.commission.findUnique({ where: { requestId: id } });
    expect(commission?.amountMad).toBeCloseTo(winnerPrice * commission!.rate, 2);
    const earnings = await http().get('/users/me/earnings').set(auth(winner)).expect(200);
    expect(earnings.body).toMatchObject({ rides: 1, grossMad: winnerPrice });
  });

  it('refuse les routes protégées sans jeton et les rôles non autorisés', async () => {
    await request(app.getHttpServer()).get('/requests/mine').expect(401);
    const client = await register('CLIENT', 4);
    await request(app.getHttpServer())
      .get('/requests/feed')
      .set({ Authorization: `Bearer ${client.accessToken}` })
      .expect(403);
    await request(app.getHttpServer())
      .get('/admin/stats')
      .set({ Authorization: `Bearer ${client.accessToken}` })
      .expect(403);
  });
});
