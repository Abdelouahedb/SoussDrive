// Budget : POST /wallet/top-ups est limité à 10 appels par minute et par IP ; ce fichier utilise les 10. N'en ajoutez pas.
import { type INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SettingsService } from '../src/pricing/settings.service.js';
import { WalletService } from '../src/wallet/wallet.service.js';

/** Solde prépayé du conducteur : recharge simulée, idempotence et cohérence du solde (vraie base PostgreSQL). */
describe('Solde prépayé du conducteur (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const run = Date.now().toString().slice(-7);
  // Préfixe +2127 : ne collisionne pas avec ride-flow.e2e-spec.ts (+2126) quand les fichiers tournent en parallèle.
  const phone = (n: number) => `+2127${run}${n}`.slice(0, 13);
  const createdUsers: string[] = [];
  const auth = (t: { accessToken: string }) => ({ Authorization: `Bearer ${t.accessToken}` });
  const vehicle = (plate: string) => ({ type: 'CAR', model: 'Dacia Sandero', plate, seats: 4 });

  const register = async (role: 'CLIENT' | 'DRIVER', n: number, veh?: object) => {
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ fullName: `Test ${role} ${n}`, phone: phone(n), password: 'motdepasse1', role, vehicle: veh })
      .expect(201);
    createdUsers.push(res.body.user.id);
    return res.body as { accessToken: string; user: { id: string } };
  };

  const topUp = (t: { accessToken: string }, amountMad: number, idempotencyKey: string) =>
    request(app.getHttpServer()).post('/wallet/top-ups').set(auth(t)).send({ amountMad, idempotencyKey });

  let client: Awaited<ReturnType<typeof register>>;
  let d1: Awaited<ReturnType<typeof register>>;
  let d2: Awaited<ReturnType<typeof register>>;
  let d4: Awaited<ReturnType<typeof register>>;
  let openRequestId: string;
  const key = randomUUID();

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = app.get(PrismaService);
    client = await register('CLIENT', 1);
    d1 = await register('DRIVER', 2, vehicle('1-A-40'));
    d2 = await register('DRIVER', 3, vehicle('2-A-40'));

    // Les montants attendus ci-dessous (20,00 MAD pour 200 MAD) supposent la commission de 0,1 des réglages.
    expect((await app.get(SettingsService).get()).commissionRate).toBe(0.1);
    // Conducteur au solde nul et au permis vérifié, face à une demande ouverte à 200 MAD.
    d4 = await register('DRIVER', 4, vehicle('4-A-40'));
    await prisma.driverProfile.update({ where: { userId: d4.user.id }, data: { licenseStatus: 'APPROVED' } });
    const open = await prisma.rideRequest.create({
      data: {
        clientRequestId: randomUUID(),
        clientId: client.user.id,
        originLabel: 'Agadir',
        originLat: 30.42,
        originLng: -9.59,
        destLabel: 'Inezgane',
        destLat: 30.35,
        destLng: -9.54,
        departureAt: new Date(Date.now() + 3 * 3_600_000),
        vehicleType: 'CAR',
        seats: 1,
        distanceKm: 12,
        minPriceMad: 20,
        priceMad: 200,
        status: 'OPEN',
      },
    });
    openRequestId = open.id;
  });

  afterAll(async () => {
    await prisma.walletEntry.deleteMany({ where: { driverId: { in: createdUsers } } });
    await prisma.rideRequest.updateMany({ where: { clientId: { in: createdUsers } }, data: { acceptedOfferId: null } });
    await prisma.rideRequest.deleteMany({ where: { clientId: { in: createdUsers } } });
    await prisma.user.deleteMany({ where: { id: { in: createdUsers } } });
    await app.close();
  });

  it('crédite une recharge une seule fois pour la même clé', async () => {
    await topUp(d1, 100, key).expect(200);
    const second = await topUp(d1, 100, key).expect(200);
    expect(second.body.balanceMad).toBe(100);
    expect(second.body.entries).toHaveLength(1);
    expect(second.body.entries[0]).toMatchObject({ kind: 'TOPUP', balanceAfterMad: 100 });
  });

  it('ne crédite qu’une fois deux recharges simultanées', async () => {
    const k = randomUUID();
    const results = await Promise.all([topUp(d1, 50, k), topUp(d1, 50, k)]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    const wallet = await request(app.getHttpServer()).get('/wallet').set(auth(d1)).expect(200);
    expect(wallet.body.balanceMad).toBe(150);
    expect(wallet.body.entries.filter((e: { kind: string }) => e.kind === 'TOPUP')).toHaveLength(2);
  });

  it('refuse une clé déjà utilisée par un autre conducteur', async () => {
    const res = await topUp(d2, 100, key).expect(409);
    expect(res.body.balanceMad).toBeUndefined();
    const wallet = await request(app.getHttpServer()).get('/wallet').set(auth(d2)).expect(200);
    expect(wallet.body.balanceMad).toBe(0);
  });

  it('refuse les montants hors limites', async () => {
    for (const amount of [19, 1001, 50.5]) await topUp(d2, amount, randomUUID()).expect(400);
  });

  it('refuse la recharge aux clients', async () => {
    await topUp(client, 50, randomUUID()).expect(403);
  });

  it('garde un solde égal à la somme des mouvements', async () => {
    for (const driver of [d1, d2]) {
      const profile = await prisma.driverProfile.findUniqueOrThrow({ where: { userId: driver.user.id } });
      const sum = await prisma.walletEntry.aggregate({
        where: { driverId: driver.user.id },
        _sum: { amountCentimes: true },
      });
      expect(profile.balanceCentimes).toBe(sum._sum.amountCentimes ?? 0);
    }
  });

  const offer = (priceMad: number) =>
    request(app.getHttpServer()).post(`/requests/${openRequestId}/offers`).set(auth(d4)).send({ priceMad });

  it('bloque l’offre si le solde ne couvre pas la commission', async () => {
    const res = await offer(200).expect(403);
    expect(res.body.code).toBe('INSUFFICIENT_BALANCE');
    expect(res.body.message).toContain('20,00 MAD');
  });

  it('accepte quand le solde couvre exactement la commission', async () => {
    await topUp(d4, 20, randomUUID()).expect(200);
    await offer(200).expect(201);
    await offer(201).expect(403);
  });

  it('ne recontrôle pas le solde quand le client accepte', async () => {
    const offerRow = await prisma.offer.findFirstOrThrow({ where: { requestId: openRequestId, driverId: d4.user.id } });
    await prisma.$transaction((tx) =>
      app.get(WalletService).apply(tx, d4.user.id, { kind: 'ADMIN_DEBIT', amountCentimes: -2000, note: 'Test' }),
    );
    await request(app.getHttpServer()).post(`/offers/${offerRow.id}/accept`).set(auth(client)).expect(204);
  });

  describe('administration des soldes', () => {
    let admin: { accessToken: string };
    let adminId: string;
    const adjust = (driverId: string, body: object) =>
      request(app.getHttpServer()).post(`/admin/wallets/${driverId}/adjust`).set(auth(admin)).send(body);

    beforeAll(async () => {
      const registered = await register('CLIENT', 5);
      adminId = registered.user.id;
      await prisma.user.update({ where: { id: registered.user.id }, data: { role: 'ADMIN' } });
      // Le rôle est lu dans le JWT : il faut se reconnecter pour qu'il porte ADMIN.
      const login = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ phone: phone(5), password: 'motdepasse1' })
        .expect(200);
      admin = login.body;
    });

    it('laisse l’admin créditer et débiter avec un motif', async () => {
      const note = 'Espèces reçues à l’agence';
      const credit = await adjust(d1.user.id, { amountMad: 50, note }).expect(200);
      expect(credit.body.entries[0]).toMatchObject({ kind: 'ADMIN_CREDIT', amountMad: 50, note });
      expect(credit.body.driver.id).toBe(d1.user.id);
      const debit = await adjust(d1.user.id, { amountMad: -20, note: 'Correction' }).expect(200);
      expect(debit.body.entries[0]).toMatchObject({ kind: 'ADMIN_DEBIT', amountMad: -20, note: 'Correction' });
      await adjust(d1.user.id, { amountMad: 10 }).expect(400);
      const own = await request(app.getHttpServer()).get('/wallet').set(auth(d1)).expect(200);
      expect(own.body.balanceMad).toBe(debit.body.balanceMad);
      expect(own.body.balanceMad).toBe(180);
    });

    it('refuse un ajustement pour un conducteur inconnu', async () => {
      // Seulement les mouvements de cet admin : d'autres fichiers e2e (et une appli en marche) écrivent dans la même base.
      const before = await prisma.walletEntry.count({ where: { adminId } });
      await adjust(randomUUID(), { amountMad: 10, note: 'Test' }).expect(404);
      await adjust(client.user.id, { amountMad: 10, note: 'Test' }).expect(404);
      expect(await prisma.walletEntry.count({ where: { adminId } })).toBe(before);
    });

    it('liste les soldes du plus bas au plus haut', async () => {
      const res = await request(app.getHttpServer()).get('/admin/wallets').set(auth(admin)).expect(200);
      const balances = res.body.map((r: { balanceMad: number }) => r.balanceMad);
      expect(balances).toEqual([...balances].sort((a: number, b: number) => a - b));
      const row = res.body.find((r: { driver: { id: string } }) => r.driver.id === d1.user.id);
      expect(row).toMatchObject({ balanceMad: 180 });
      expect(typeof row.lastEntryAt).toBe('string');
    });

    it('résume les soldes dans les statistiques', async () => {
      const res = await request(app.getHttpServer()).get('/admin/stats').set(auth(admin)).expect(200);
      expect(res.body.negativeBalancesMad).toBeGreaterThanOrEqual(0);
      expect(res.body.prepaidBalancesMad).toBeGreaterThanOrEqual(0);
      expect(res.body).not.toHaveProperty('commissionDueMad');
    });

    it('n’expose plus le marquage manuel', async () => {
      await request(app.getHttpServer()).post(`/admin/commissions/${randomUUID()}/paid`).set(auth(admin)).expect(404);
    });

    it('refuse la liste des soldes à un conducteur', async () => {
      await request(app.getHttpServer()).get('/admin/wallets').set(auth(d1)).expect(403);
    });
  });

  it('garde, pour chaque conducteur du fichier, un solde égal à la somme de ses mouvements', async () => {
    for (const driver of [d1, d2, d4]) {
      const profile = await prisma.driverProfile.findUniqueOrThrow({ where: { userId: driver.user.id } });
      const sum = await prisma.walletEntry.aggregate({
        where: { driverId: driver.user.id },
        _sum: { amountCentimes: true },
      });
      expect(profile.balanceCentimes).toBe(sum._sum.amountCentimes ?? 0);
    }
  });
});
