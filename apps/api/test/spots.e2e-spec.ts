import { type INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { minPriceFor, type PricingSettings, type SpotCardDto } from '@soussdrive/shared';
import { randomUUID } from 'node:crypto';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { SettingsService } from '../src/pricing/settings.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SPOT_PHOTO_DIR } from '../src/spots/spot-photos.js';

/**
 * Lieux à découvrir (API publique), contre la vraie base. D'autres lieux publiés (démo) peuvent
 * exister : chaque vérification d'ordre ou de nom se limite aux lieux créés par ce fichier.
 */
describe('Lieux à découvrir (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let settings: PricingSettings;
  const run = Date.now().toString().slice(-7);
  const createdUsers: string[] = [];
  const createdSpots: string[] = [];
  const writtenFiles: string[] = [];
  let client: { accessToken: string; user: { id: string } };
  let hidden: { id: string };
  let ids: string[];
  let paradise: { id: string };
  const jpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const photoId = randomUUID();

  const http = () => request(app.getHttpServer());
  const auth = (t: { accessToken: string }) => ({ Authorization: `Bearer ${t.accessToken}` });
  const mine = (spots: SpotCardDto[]) => spots.filter((s) => ids.includes(s.id));

  const spot = async (name: string, rank: number, lat: number, lng: number, published = true) => {
    const s = await prisma.spot.create({
      data: {
        name, city: 'Agadir', province: 'Agadir Ida-Outanane', lat, lng, crowdNote: 'Calme le matin.',
        description: 'Un lieu de test.', rank, published,
        photos: { create: [{ file: randomUUID(), position: 0, credit: 'Photo : test' }] },
      },
    });
    createdSpots.push(s.id);
    return s;
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = app.get(PrismaService);
    settings = await app.get(SettingsService).get();

    const res = await http()
      .post('/auth/register')
      .send({ fullName: 'Test Spots', phone: `+2125${run}1`, password: 'motdepasse1', role: 'CLIENT' })
      .expect(201);
    client = res.body;
    createdUsers.push(client.user.id);

    // Créés avant le premier GET /spots : l'insertion directe ne vide pas le cache des distances.
    paradise = await spot('Paradise Valley', 1, 30.5894, -9.5228);
    const taghazout = await spot('Taghazout', 2, 30.5436, -9.7094);
    const oufella = await spot('Agadir Oufella', 3, 30.4416, -9.618);
    hidden = await spot('Lieu masqué', 4, 30.43, -9.6, false);
    ids = [paradise.id, taghazout.id, oufella.id, hidden.id];
  });

  afterAll(async () => {
    await prisma.spot.deleteMany({ where: { id: { in: createdSpots } } });
    await prisma.user.deleteMany({ where: { id: { in: createdUsers } } });
    for (const f of writtenFiles) await rm(f, { force: true });
    await app.close();
  });

  it('liste les lieux publiés par rang ou par distance', async () => {
    const pop = await http().get('/spots').set(auth(client)).expect(200);
    expect(pop.body.origin).toEqual({ lat: 30.4278, lng: -9.5981, isDefault: true });
    expect(mine(pop.body.spots).map((s) => s.name)).toEqual(['Paradise Valley', 'Taghazout', 'Agadir Oufella']);
    const near = await http().get('/spots?lat=30.54361&lng=-9.70939&sort=near').set(auth(client)).expect(200);
    expect(near.body.origin).toEqual({ lat: 30.544, lng: -9.709, isDefault: false });
    expect(mine(near.body.spots)[0]!.name).toBe('Taghazout');
    const far = await http().get('/spots?lat=31.6295&lng=-7.9811').set(auth(client)).expect(200); // Marrakech
    expect(far.body.origin.isDefault).toBe(true);
    await http().get(`/spots/${hidden.id}`).set(auth(client)).expect(404);
    await http().get('/spots').expect(401);
  });

  it('affiche le même prix minimum que l’écran Demander', async () => {
    const list = await http().get('/spots?lat=30.4249&lng=-9.5995').set(auth(client)).expect(200);
    const card = list.body.spots.find((s: SpotCardDto) => s.id === paradise.id);
    const o = list.body.origin;
    const quote = await http().post('/pricing/quote').set(auth(client)).send({ vehicleType: 'CAR',
      origin: { label: 'Départ', lat: o.lat, lng: o.lng }, destination: { label: 'Paradise Valley', lat: 30.5894, lng: -9.5228 } }).expect(200);
    const detail = await http().get(`/spots/${card.id}?lat=30.4249&lng=-9.5995`).set(auth(client)).expect(200);
    expect(detail.body.oneWayMinMad).toBe(quote.body.minPriceMad);
    expect(Math.abs(card.oneWayMinMad - quote.body.minPriceMad)).toBeLessThanOrEqual(1);
    expect(detail.body.roundTripMinMad).toBe(minPriceFor(detail.body.distanceKm, 'ROUND_TRIP', 'CAR', settings).minPriceMad);
    expect(detail.body.photos[0].url).toMatch(/^\/spots\/photos\/[0-9a-f-]{36}-1600\.jpg$/);
    expect(card.coverUrl).toMatch(/^\/spots\/photos\/[0-9a-f-]{36}-800\.jpg$/);
  });

  it('sert les photos sans connexion, et rien d’autre', async () => {
    const path = join(SPOT_PHOTO_DIR, `${photoId}-800.jpg`);
    writtenFiles.push(path);
    await writeFile(path, jpegBytes);
    const res = await http().get(`/spots/photos/${photoId}-800.jpg`).expect(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
    expect(res.headers['cache-control']).toBe('public, max-age=604800, immutable');
    await http().get('/spots/photos/..%2F..%2F.env').expect(404);
    await http().get(`/spots/photos/${randomUUID()}-800.jpg`).expect(404);
  });
});
