// Ce fichier fait 3 envois de dossier ; POST /users/me/license est limité à 10 appels par minute et par IP.
import { type INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import type { FaceMatcher as FaceMatcherType } from '../src/face/face-matcher.js';
import { FaceMatcher } from '../src/face/face-matcher.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

// Dossier de téléversement propre à ce fichier, fixé avant le chargement de l'API :
// license.e2e-spec.ts envoie aussi des permis en parallèle.
const uploads = await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const previous = process.env.UPLOAD_DIR;
  const dir = mkdtempSync(path.join(tmpdir(), 'soussdrive-decision-'));
  process.env.UPLOAD_DIR = dir;
  return { dir, previous };
});

type Session = { accessToken: string; user: { id: string } };
const PHOTOS = ['front', 'back', 'selfie'] as const;

/** Décision de l'admin sur le dossier du permis, photos protégées (TS13) et nouvel envoi après un refus. */
describe('Décision de l’admin sur le permis (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const faceMatcher = { analyze: vi.fn<FaceMatcherType['analyze']>() };
  const run = Date.now().toString().slice(-7);
  const phone = (n: number) => `+2126${run.slice(-6)}7${n}`;
  const created: string[] = [];
  const auth = (t: Session) => ({ Authorization: `Bearer ${t.accessToken}` });

  const register = async (role: 'CLIENT' | 'DRIVER', n: number): Promise<Session> => {
    const vehicle = role === 'DRIVER' ? { type: 'CAR', model: 'Renault Clio', plate: `${n}-C-40`, seats: 4 } : undefined;
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ fullName: `Test Décision ${n}`, phone: phone(n), password: 'motdepasse1', role, vehicle })
      .expect(201);
    created.push(res.body.user.id);
    return res.body as Session;
  };

  const submit = (t: Session) => {
    const req = request(app.getHttpServer()).post('/users/me/license').set(auth(t));
    for (const field of PHOTOS) {
      req.attach(field, Buffer.from(`photo de test ${field}`), { filename: `${field}.jpg`, contentType: 'image/jpeg' });
    }
    return req;
  };
  const review = (userId: string, body: object) =>
    request(app.getHttpServer()).post(`/admin/users/${userId}/license`).set(auth(admin)).send(body);
  const photo = (t: Session, userId: string, name: string) =>
    request(app.getHttpServer()).get(`/admin/users/${userId}/license/${name}`).set(auth(t)).buffer(true);
  const profile = (t: Session) => prisma.driverProfile.findUniqueOrThrow({ where: { userId: t.user.id } });
  const storedFiles = async (t: Session) => {
    const p = await profile(t);
    return [p.licenseFrontPath, p.licenseBackPath, p.selfiePath];
  };

  let admin: Session;
  let d1: Session;
  let d2: Session;
  let client: Session;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(FaceMatcher)
      .useValue(faceMatcher)
      .compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = app.get(PrismaService);
    d1 = await register('DRIVER', 1);
    d2 = await register('DRIVER', 2);
    client = await register('CLIENT', 3);
    const registered = await register('CLIENT', 4);
    await prisma.user.update({ where: { id: registered.user.id }, data: { role: 'ADMIN' } });
    // Le rôle est lu dans le JWT : il faut se reconnecter pour qu'il porte ADMIN.
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ phone: phone(4), password: 'motdepasse1' })
      .expect(200);
    admin = login.body as Session;
  });

  beforeEach(() => {
    faceMatcher.analyze.mockReset();
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: created } } });
    await app.close();
    rmSync(uploads.dir, { recursive: true, force: true });
    if (uploads.previous === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = uploads.previous;
  });

  it('montre le dossier complet à l’admin, photos comprises', async () => {
    faceMatcher.analyze.mockResolvedValueOnce({ status: 'COMPUTED', similarity: 0.52 });
    await submit(d1).expect(201);

    const list = await request(app.getHttpServer()).get('/admin/users?pendingLicense=true').set(auth(admin)).expect(200);
    const row = (list.body as { id: string }[]).find((u) => u.id === d1.user.id);
    const base = `/admin/users/${d1.user.id}/license`;
    expect(row).toMatchObject({
      licenseStatus: 'PENDING',
      licensePhotos: { front: `${base}/front`, back: `${base}/back`, selfie: `${base}/selfie` },
      faceCheck: 'COMPUTED',
      faceSimilarity: 0.52,
      licenseSubmittedAt: expect.any(String),
    });
    expect(row).not.toHaveProperty('licensePhotoUrl');

    for (const name of PHOTOS) {
      const res = await photo(admin, d1.user.id, name).expect(200);
      expect(Buffer.isBuffer(res.body) && res.body.toString()).toBe(`photo de test ${name}`);
    }
    await photo(admin, d1.user.id, 'passport').expect(400);
  });

  it('ne montre jamais les photos à un client ni à un autre conducteur (TS13)', async () => {
    await photo(client, d1.user.id, 'selfie').expect(403);
    await photo(d2, d1.user.id, 'front').expect(403);
  });

  it('refuse avec un motif, que le conducteur voit dans son profil', async () => {
    await review(d1.user.id, { decision: 'REJECTED' }).expect(400);
    await review(d1.user.id, { decision: 'REJECTED', reason: 'FACE_MISMATCH' }).expect(204);
    const me = await request(app.getHttpServer()).get('/users/me').set(auth(d1)).expect(200);
    expect(me.body).toMatchObject({ licenseStatus: 'REJECTED', licenseRejectReason: 'FACE_MISMATCH' });

    const again = await review(d1.user.id, { decision: 'REJECTED', reason: 'BLURRY' }).expect(409);
    expect(again.body).toMatchObject({ code: 'LICENSE_NOT_PENDING', message: 'Ce dossier n’est plus en attente de vérification.' });
  });

  it('accepte un nouvel envoi après un refus et supprime les anciennes photos', async () => {
    const old = await storedFiles(d1);
    faceMatcher.analyze.mockResolvedValueOnce({ status: 'COMPUTED', similarity: 0.47 });
    const res = await submit(d1).expect(201);
    expect(res.body).toMatchObject({ licenseStatus: 'PENDING', licenseRejectReason: null });

    for (const name of old) expect(existsSync(join(uploads.dir, name!))).toBe(false);
    const fresh = await storedFiles(d1);
    for (const name of fresh) expect(existsSync(join(uploads.dir, name!))).toBe(true);
    expect(await profile(d1)).toMatchObject({ faceSimilarity: 0.47, licenseRejectReason: null });
  });

  it('n’enregistre qu’une seule de deux validations simultanées', async () => {
    const results = await Promise.all([review(d1.user.id, { decision: 'APPROVED' }), review(d1.user.id, { decision: 'APPROVED' })]);
    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([204, 409]);
    expect(results.find((r) => r.status === 409)?.body.code).toBe('LICENSE_NOT_PENDING');
    expect(await profile(d1)).toMatchObject({ licenseStatus: 'APPROVED', licenseRejectReason: null });

    const res = await submit(d1).expect(409);
    expect(res.body).toMatchObject({ code: 'LICENSE_ALREADY_APPROVED', message: 'Votre permis est déjà vérifié.' });
  });

  it('répond 404 pour un conducteur inconnu ou sans photo', async () => {
    const unknown = await review(randomUUID(), { decision: 'APPROVED' }).expect(404);
    expect(unknown.body.message).toBe('Ce conducteur n’existe pas.');
    const none = await photo(admin, d2.user.id, 'front').expect(404);
    expect(none.body.message).toBe('Aucune photo pour ce conducteur.');
  });
});
