import { type INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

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
  });

  afterAll(async () => {
    await prisma.walletEntry.deleteMany({ where: { driverId: { in: createdUsers } } });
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
    await topUp(d2, 100, key).expect(409);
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
});
