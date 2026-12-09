import { type INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { CHAT_UPLOAD_DIR } from '../src/messages/chat-uploads.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { ExpiryService } from '../src/requests/expiry.service.js';
import { LifecycleService } from '../src/requests/lifecycle.service.js';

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
    // Fichiers envoyés dans la messagerie pendant le test.
    const media = await prisma.message.findMany({ where: { requestId: { in: ids }, mediaPath: { not: null } } });
    await Promise.all(media.map((m) => unlink(join(CHAT_UPLOAD_DIR, m.mediaPath!)).catch(() => undefined)));
    await prisma.walletEntry.deleteMany({ where: { driverId: { in: createdUsers } } });
    await prisma.commission.deleteMany({ where: { requestId: { in: ids } } });
    await prisma.review.deleteMany({ where: { requestId: { in: ids } } });
    await prisma.rideRequest.updateMany({ where: { id: { in: ids } }, data: { acceptedOfferId: null } });
    await prisma.rideRequest.deleteMany({ where: { id: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: createdUsers } } });
    await app.close();
  });

  const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);
  const ride = (clientId: string, status: 'OPEN' | 'MATCHED' | 'COMPLETED', departureAt: Date, extra: object = {}) =>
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
    // Profil : le numéro se modifie, il est validé, et un numéro déjà pris est refusé.
    const newPhone = phone(9);
    const changed = await http().patch('/users/me').set(auth(client)).send({ phone: newPhone.replace('+212', '0') }).expect(200);
    expect(changed.body.phone).toBe(newPhone);
    await http().patch('/users/me').set(auth(client)).send({ phone: '12345' }).expect(400);
    await http().patch('/users/me').set(auth(d1)).send({ phone: newPhone }).expect(409);
    await http().post('/auth/login').send({ phone: newPhone, password: 'motdepasse1' }).expect(200);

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
    // Chaque conducteur recharge 100 MAD : la commission sera prélevée sur ce solde.
    for (const d of [d1, d2]) {
      await http().post('/wallet/top-ups').set(auth(d)).send({ amountMad: 100, idempotencyKey: randomUUID() }).expect(200);
    }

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

    // Une offre en attente ne peut qu'augmenter ; la même hausse envoyée deux fois en même temps ne passe qu'une fois
    // (l'autre reçoit 409 si les deux se croisent, 400 si elle arrive après : le prix n'est plus supérieur).
    await http().post(`/requests/${id}/offers`).set(auth(d2)).send({ priceMad: body.priceMad + 20 }).expect(400);
    const raises = await Promise.all([
      http().post(`/requests/${id}/offers`).set(auth(d2)).send({ priceMad: body.priceMad + 25 }),
      http().post(`/requests/${id}/offers`).set(auth(d2)).send({ priceMad: body.priceMad + 25 }),
    ]);
    const statuses = raises.map((x) => x.status).sort((x, y) => x - y);
    expect(statuses[0]).toBe(201);
    expect([400, 409]).toContain(statuses[1]);
    const o2Price = body.priceMad + 25;

    const offers = await http().get(`/requests/${id}/offers`).set(auth(client)).expect(200);
    expect(offers.body).toHaveLength(2);
    expect(offers.body.find((o: { id: string }) => o.id === o2.body.id).priceMad).toBe(o2Price);

    // Historique des propositions du conducteur, avec le trajet.
    const history = await http().get('/offers/mine').set(auth(d1)).expect(200);
    expect(history.body).toEqual([
      expect.objectContaining({ id: o1.body.id, status: 'PENDING', request: expect.objectContaining({ id, originLabel: 'Agadir' }) }),
    ]);
    await http().get('/offers/mine').set(auth(client)).expect(403);

    // Pas de contact avant l'acceptation : la messagerie est fermée.
    await http().post(`/requests/${id}/messages`).set(auth(client)).send({ body: 'Salut' }).expect(409);

    // Deux acceptations simultanées : une seule réussit.
    const [a, b] = await Promise.all([
      http().post(`/offers/${o1.body.id}/accept`).set(auth(client)),
      http().post(`/offers/${o2.body.id}/accept`).set(auth(client)),
    ]);
    expect([a.status, b.status].sort()).toEqual([204, 409]);
    const winner = a.status === 204 ? d1 : d2;
    const winnerPrice = a.status === 204 ? o1.body.priceMad : o2Price;
    // L'offre perdante apparaît fermée dans l'historique de son conducteur.
    const loserHistory = await http().get('/offers/mine').set(auth(winner === d1 ? d2 : d1)).expect(200);
    expect(loserHistory.body[0].status).toBe('CLOSED');

    const matched = await http().get(`/requests/${id}`).set(auth(client)).expect(200);
    expect(matched.body.status).toBe('MATCHED');
    expect(matched.body.driver.id).toBe(winner.user.id);
    expect(matched.body.counterpartPhone).toMatch(/^\+212/);

    // Messagerie ouverte entre le client et le conducteur choisi.
    await http().post(`/requests/${id}/messages`).set(auth(client)).send({ body: 'Je suis devant la fac.' }).expect(201);
    const msgs = await http().get(`/requests/${id}/messages`).set(auth(winner)).expect(200);
    expect(msgs.body).toHaveLength(1);
    expect(msgs.body[0].kind).toBe('TEXT');
    // Le nom de l'expéditeur sert aux notifications.
    expect(msgs.body[0].senderName).toBe('Test CLIENT 1');

    // Position partagée : l'adresse est retrouvée par le serveur.
    const loc = await http()
      .post(`/requests/${id}/messages`)
      .set(auth(winner))
      .send({ location: { lat: 30.4215, lng: -9.5905 } })
      .expect(201);
    expect(loc.body).toMatchObject({ kind: 'LOCATION', location: { lat: 30.4215, lng: -9.5905 } });
    expect(loc.body.body.length).toBeGreaterThan(0);

    // Photo : envoyée en multipart, lisible par lien signé sans jeton, refusée avec un faux lien.
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    const photo = await http()
      .post(`/requests/${id}/messages/media`)
      .set(auth(client))
      .attach('file', png, { filename: 'photo.png', contentType: 'image/png' })
      .expect(201);
    expect(photo.body.kind).toBe('IMAGE');
    expect(photo.body.media.url).toMatch(/^\/media\//);
    const served = await http().get(photo.body.media.url).expect(200);
    expect(served.headers['content-type']).toMatch(/image\/png/);
    await http().get('/media/ceci-n-est-pas-un-lien-valide-du-tout').expect(404);
    // Jeton de notification : enregistré pour l'appareil, refusé s'il est mal formé, retiré à la déconnexion.
    const pushToken = `ExponentPushToken[test-${run}]`;
    await http().post('/users/me/push-tokens').set(auth(winner)).send({ token: pushToken, platform: 'ios' }).expect(204);
    expect(await prisma.pushToken.findUnique({ where: { token: pushToken } })).toMatchObject({ userId: winner.user.id });
    await http().post('/users/me/push-tokens').set(auth(winner)).send({ token: 'pas-un-jeton' }).expect(400);
    await http().delete('/users/me/push-tokens').set(auth(winner)).send({ token: pushToken }).expect(204);
    expect(await prisma.pushToken.findUnique({ where: { token: pushToken } })).toBeNull();

    // Un fichier qui n'est ni une photo ni une vidéo est refusé.
    await http()
      .post(`/requests/${id}/messages/media`)
      .set(auth(client))
      .attach('file', Buffer.from('bonjour'), { filename: 'note.txt', contentType: 'text/plain' })
      .expect(400);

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
    // Départ dans 2 h : trop tôt pour démarrer (au plus tôt 1 h avant).
    await http().post(`/requests/${id}/start`).set(auth(winner)).expect(409);
    await prisma.rideRequest.update({ where: { id }, data: { departureAt: new Date(Date.now() + 30 * 60_000) } });
    // Le client ne confirme le début qu'une fois la course démarrée par le conducteur.
    await http().post(`/requests/${id}/confirm-start`).set(auth(client)).expect(409);
    await http().post(`/requests/${id}/start`).set(auth(winner)).expect(204);
    await http().post(`/requests/${id}/confirm-start`).set(auth(winner)).expect(403);
    await http().post(`/requests/${id}/confirm-start`).set(auth(client)).expect(204);
    await http().post(`/requests/${id}/confirm-start`).set(auth(client)).expect(409);
    const started = await http().get(`/requests/${id}`).set(auth(winner)).expect(200);
    expect(started.body.startedAt).not.toBeNull();
    expect(started.body.startConfirmedAt).not.toBeNull();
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

    // La commission est prélevée sur le solde du conducteur choisi, pas sur celui de l'autre.
    const w = await http().get('/wallet').set(auth(winner)).expect(200);
    expect(w.body.balanceMad).toBeCloseTo(100 - commission!.amountMad, 2);
    expect(w.body.entries[0]).toMatchObject({ kind: 'COMMISSION', ride: { requestId: id } });
    expect(commission!.status).toBe('PAID');
    // Invariant : le solde du conducteur est la somme de ses mouvements (lui seul : les autres fichiers tournent en parallèle).
    const winnerProfile = await prisma.driverProfile.findUniqueOrThrow({ where: { userId: winner.user.id } });
    const winnerSum = await prisma.walletEntry.aggregate({ where: { driverId: winner.user.id }, _sum: { amountCentimes: true } });
    expect(winnerProfile.balanceCentimes).toBe(winnerSum._sum.amountCentimes ?? 0);
    const l = await http().get('/wallet').set(auth(loser)).expect(200);
    expect(l.body.balanceMad).toBe(100);
  });

  it('fait expirer les courses périmées et confirme les arrivées oubliées', async () => {
    const client = await register('CLIENT', 5);
    const driver = await register('DRIVER', 6, { type: 'CAR', model: 'Dacia Logan', plate: '3-A-40', seats: 4 });
    const oldOpen = await ride(client.user.id, 'OPEN', hoursAgo(2));
    const recentOpen = await ride(client.user.id, 'OPEN', hoursAgo(0.5));
    const oldMatched = await ride(client.user.id, 'MATCHED', hoursAgo(7), { driverId: driver.user.id });
    const forgotten = await ride(client.user.id, 'COMPLETED', hoursAgo(30), { driverId: driver.user.id, completedAt: hoursAgo(25) });

    await app.get(ExpiryService).run();

    const status = async (id: string) => (await prisma.rideRequest.findUniqueOrThrow({ where: { id } })).status;
    expect(await status(oldOpen.id)).toBe('EXPIRED');
    expect(await status(recentOpen.id)).toBe('OPEN');
    expect(await status(oldMatched.id)).toBe('EXPIRED');
    expect(await status(forgotten.id)).toBe('CONFIRMED');
    const commission = await prisma.commission.findUnique({ where: { requestId: forgotten.id } });
    expect(commission).not.toBeNull();
    // Solde négatif admis : la commission est prélevée même sans recharge.
    const profile = await prisma.driverProfile.findUniqueOrThrow({ where: { userId: driver.user.id } });
    expect(profile.balanceCentimes).toBe(-Math.round(commission!.amountMad * 100));
    expect(await prisma.walletEntry.count({ where: { driverId: driver.user.id, kind: 'COMMISSION', commissionId: commission!.id } })).toBe(1);
  });

  it('ne prélève qu’une fois si deux confirmations arrivent ensemble', async () => {
    const client = await register('CLIENT', 7);
    const driver = await register('DRIVER', 8, { type: 'CAR', model: 'Dacia Duster', plate: '4-A-40', seats: 4 });
    const completed = await ride(client.user.id, 'COMPLETED', hoursAgo(2), { driverId: driver.user.id, completedAt: hoursAgo(1) });

    const lifecycle = app.get(LifecycleService);
    const results = await Promise.all([lifecycle.close(completed.id), lifecycle.close(completed.id)]);
    expect([...results].sort((a, b) => Number(a) - Number(b))).toEqual([false, true]);

    const commission = await prisma.commission.findUniqueOrThrow({ where: { requestId: completed.id } });
    expect(await prisma.walletEntry.count({ where: { commissionId: commission.id } })).toBe(1);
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
