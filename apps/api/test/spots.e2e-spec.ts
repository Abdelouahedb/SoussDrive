import { type INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { minPriceFor, OUT_OF_REGION_MESSAGE, type PricingSettings, type SpotCardDto } from '@soussdrive/shared';
import { randomUUID } from 'node:crypto';
import { access, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import request from 'supertest';
import sharp from 'sharp';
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
  let admin: { accessToken: string; user: { id: string } };
  let originalRanks: { id: string; rank: number }[] = [];
  let hidden: { id: string };
  let ids: string[];
  let paradise: { id: string };
  const jpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const photoId = randomUUID();
  const valid = {
    name: `Paradise Valley ${run}`, city: 'Agadir', province: 'Agadir Ida-Outanane', lat: 30.5894, lng: -9.5228,
    crowdNote: 'Calme en semaine, plein le week-end.', description: 'Des vasques d’eau claire entre les palmiers et les rochers.',
  };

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

    const reg = await http()
      .post('/auth/register')
      .send({ fullName: 'Admin Spots', phone: `+2125${run}2`, password: 'motdepasse1', role: 'CLIENT' })
      .expect(201);
    createdUsers.push(reg.body.user.id);
    await prisma.user.update({ where: { id: reg.body.user.id }, data: { role: 'ADMIN' } });
    // Le rôle est lu dans le JWT : il faut se reconnecter pour qu'il porte ADMIN.
    admin = (await http().post('/auth/login').send({ phone: `+2125${run}2`, password: 'motdepasse1' }).expect(200)).body;

    // Créés avant le premier GET /spots : l'insertion directe ne vide pas le cache des distances.
    paradise = await spot('Paradise Valley', 1, 30.5894, -9.5228);
    const taghazout = await spot('Taghazout', 2, 30.5436, -9.7094);
    const oufella = await spot('Agadir Oufella', 3, 30.4416, -9.618);
    hidden = await spot('Lieu masqué', 4, 30.43, -9.6, false);
    ids = [paradise.id, taghazout.id, oufella.id, hidden.id];
    // Les lieux de démonstration (tâche 8) peuvent exister : on retient leurs rangs pour les rétablir.
    originalRanks = (await prisma.spot.findMany({ select: { id: true, rank: true } })).filter((s) => !ids.includes(s.id));
  });

  afterAll(async () => {
    for (const o of originalRanks) await prisma.spot.updateMany({ where: { id: o.id }, data: { rank: o.rank } });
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

  it('ne compte pas les photos dans la limite de 300 requêtes par minute', async () => {
    const missing = `/spots/photos/${randomUUID()}-800.jpg`;
    const statuses = new Set<number>();
    for (let i = 0; i < 320; i++) statuses.add((await http().get(missing)).status);
    expect([...statuses]).toEqual([404]);
  });
  describe('administration', () => {
    it('réserve la gestion des lieux à l’admin et refuse un lieu hors région', async () => {
      await http().post('/admin/spots').set(auth(client)).send(valid).expect(403);
      await http().get('/admin/spots').set(auth(client)).expect(403);
      const out = await http().post('/admin/spots').set(auth(admin)).send({ ...valid, lat: 29.4436, lng: -10.1197 }).expect(400); // Legzira
      expect(out.body.message).toBe(OUT_OF_REGION_MESSAGE);
    });

    it('crée un lieu masqué, refuse de le publier sans photo, puis le publie', async () => {
      const max = (await prisma.spot.aggregate({ _max: { rank: true } }))._max.rank ?? 0;
      const s = await http().post('/admin/spots').set(auth(admin)).send(valid).expect(201);
      createdSpots.push(s.body.id);
      expect(s.body).toMatchObject({ published: false, rank: max + 1, photos: [] });
      const no = await http().patch(`/admin/spots/${s.body.id}`).set(auth(admin)).send({ published: true }).expect(400);
      expect(no.body.message).toBe('Ajoutez au moins une photo avant de publier ce lieu.');
      const withGps = await sharp({ create: { width: 2400, height: 1200, channels: 3, background: '#88aa66' } })
        .withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '30/1 35/1 0/1' } }).jpeg().toBuffer();
      const p = await http().post(`/admin/spots/${s.body.id}/photos`).set(auth(admin))
        .field('credit', 'Photo : SoussDrive').attach('photo', withGps, { filename: 'a.jpg', contentType: 'image/jpeg' }).expect(201);
      const file = p.body.photos[0].url.match(/([0-9a-f-]{36})-800\.jpg$/)![1];
      writtenFiles.push(join(SPOT_PHOTO_DIR, `${file}-800.jpg`), join(SPOT_PHOTO_DIR, `${file}-1600.jpg`));
      expect(p.body.photos[0]).toMatchObject({ credit: 'Photo : SoussDrive', position: 0 });
      const big = await sharp(join(SPOT_PHOTO_DIR, `${file}-1600.jpg`)).metadata();
      expect([big.width, big.height, big.exif]).toEqual([1600, 800, undefined]);
      await http().patch(`/admin/spots/${s.body.id}`).set(auth(admin)).send({ published: true }).expect(200);
      await http().delete(`/admin/spots/${s.body.id}/photos/${p.body.photos[0].id}`).set(auth(admin)).expect(204);
      expect((await prisma.spot.findUniqueOrThrow({ where: { id: s.body.id } })).published).toBe(false);
      await expect(access(join(SPOT_PHOTO_DIR, `${file}-800.jpg`))).rejects.toThrow();
      const bad = await http().post(`/admin/spots/${s.body.id}/photos`).set(auth(admin))
        .attach('photo', Buffer.from('pas une image'), { filename: 'a.heic', contentType: 'image/heic' }).expect(400);
      expect(bad.body.message).toBe('Envoyez une photo au format JPEG, PNG ou WEBP.');
      const fake = await http().post(`/admin/spots/${s.body.id}/photos`).set(auth(admin))
        .attach('photo', Buffer.from('pas une image'), { filename: 'a.jpg', contentType: 'image/jpeg' }).expect(400);
      expect(fake.body.message).toBe('Envoyez une photo au format JPEG, PNG ou WEBP.');
      await http().post(`/admin/spots/${s.body.id}/photos`).set(auth(admin))
        .attach('photo', Buffer.alloc(10 * 1024 * 1024 + 1024), { filename: 'g.jpg', contentType: 'image/jpeg' }).expect(400);
    });

    it('réordonne seulement avec la liste complète et supprime les fichiers', async () => {
      const s = (await http().post('/admin/spots').set(auth(admin)).send({ ...valid, name: `Second ${run}` }).expect(201)).body;
      createdSpots.push(s.id);
      const img = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#335577' } }).png().toBuffer();
      let last = s;
      for (const credit of ['A', 'B']) {
        last = (await http().post(`/admin/spots/${s.id}/photos`).set(auth(admin)).field('credit', credit)
          .attach('photo', img, { filename: 'p.png', contentType: 'image/png' }).expect(201)).body;
      }
      const files = last.photos.map((p: { url: string }) => p.url.match(/([0-9a-f-]{36})-800\.jpg$/)![1]);
      for (const f of files) writtenFiles.push(join(SPOT_PHOTO_DIR, `${f}-800.jpg`), join(SPOT_PHOTO_DIR, `${f}-1600.jpg`));
      const [a, b] = last.photos.map((p: { id: string }) => p.id);
      await http().put(`/admin/spots/${s.id}/photos/order`).set(auth(admin)).send({ ids: [a] }).expect(400);
      await http().put(`/admin/spots/${s.id}/photos/order`).set(auth(admin)).send({ ids: [b, a] }).expect(204);
      const after = (await http().get('/admin/spots').set(auth(admin)).expect(200)).body.find((x: { id: string }) => x.id === s.id);
      expect(after.photos.map((p: { credit: string }) => p.credit)).toEqual(['B', 'A']);

      const all = await prisma.spot.findMany({ orderBy: { rank: 'asc' }, select: { id: true } });
      const allIds = all.map((x) => x.id);
      const bad = await http().put('/admin/spots/order').set(auth(admin)).send({ ids: [allIds[0]] }).expect(400);
      expect(bad.body.message).toBe('La liste doit contenir tous les lieux.');
      await http().put('/admin/spots/order').set(auth(admin)).send({ ids: [...allIds].reverse() }).expect(204);
      const ranked = await prisma.spot.findMany({ orderBy: { rank: 'asc' }, select: { id: true } });
      expect(ranked.map((x) => x.id)).toEqual([...allIds].reverse());

      await http().delete(`/admin/spots/${s.id}`).set(auth(admin)).expect(204);
      for (const f of files) await expect(access(join(SPOT_PHOTO_DIR, `${f}-800.jpg`))).rejects.toThrow();
      await http().delete(`/admin/spots/${s.id}`).set(auth(admin)).expect(404);
    });
  });
});
