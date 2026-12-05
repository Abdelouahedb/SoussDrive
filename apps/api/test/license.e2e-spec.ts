// Budget : POST /users/me/license est limité à 10 appels par minute et par IP ; ce fichier en fait exactement 10.
// Le test du client compte aussi, car la limite s'applique avant le contrôle du rôle. N'en ajoutez pas.
import { type INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import type { FaceMatcher as FaceMatcherType } from '../src/face/face-matcher.js';
import { FaceMatcher } from '../src/face/face-matcher.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

// Dossier de téléversement propre à ce fichier, fixé avant le chargement de l'API : license-review.e2e-spec.ts
// envoie aussi des permis en parallèle, et le compte des fichiers doit rester exact.
const uploads = await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const previous = process.env.UPLOAD_DIR;
  const dir = mkdtempSync(path.join(tmpdir(), 'soussdrive-permis-'));
  process.env.UPLOAD_DIR = dir;
  return { dir, previous };
});

type Field = 'front' | 'back' | 'selfie';
type Session = { accessToken: string; user: { id: string } };

/** Envoi du dossier du permis : trois photos, comparaison des visages simulée, règles de statut (vraie base PostgreSQL). */
describe('Envoi du permis par le conducteur (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const faceMatcher = { analyze: vi.fn<FaceMatcherType['analyze']>() };
  const run = Date.now().toString().slice(-7);
  const phone = (n: number) => `+2126${run.slice(-6)}8${n}`;
  const created: string[] = [];
  const auth = (t: Session) => ({ Authorization: `Bearer ${t.accessToken}` });

  const register = async (role: 'CLIENT' | 'DRIVER', n: number): Promise<Session> => {
    const vehicle = role === 'DRIVER' ? { type: 'CAR', model: 'Dacia Logan', plate: `${n}-B-40`, seats: 4 } : undefined;
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ fullName: `Test Permis ${n}`, phone: phone(n), password: 'motdepasse1', role, vehicle })
      .expect(201);
    created.push(res.body.user.id);
    return res.body as Session;
  };

  /** Chaque photo porte le nom de son champ, pour vérifier l'ordre des arguments du moteur. */
  const submit = (t: Session, fields: readonly Field[] = ['front', 'back', 'selfie']) => {
    const req = request(app.getHttpServer()).post('/users/me/license').set(auth(t));
    for (const field of fields) {
      req.attach(field, Buffer.from(`photo de test ${field}`), { filename: `${field}.jpg`, contentType: 'image/jpeg' });
    }
    return req;
  };

  const countUploads = () => readdirSync(uploads.dir).filter((f) => f.startsWith('license-') || f.startsWith('selfie-')).length;
  const profile = (t: Session) => prisma.driverProfile.findUniqueOrThrow({ where: { userId: t.user.id } });
  const storedFiles = async (t: Session) => {
    const p = await profile(t);
    return [p.licenseFrontPath, p.licenseBackPath, p.selfiePath];
  };

  let first: Session;
  let rejected: Session;
  let noFaceOnLicense: Session;
  let unavailable: Session;
  let racer: Session;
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
    first = await register('DRIVER', 1);
    rejected = await register('DRIVER', 2);
    noFaceOnLicense = await register('DRIVER', 3);
    unavailable = await register('DRIVER', 4);
    racer = await register('DRIVER', 5);
    client = await register('CLIENT', 6);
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

  it('enregistre un dossier complet en attente, avec l’indice du visage', async () => {
    faceMatcher.analyze.mockResolvedValueOnce({ status: 'COMPUTED', similarity: 0.52 });
    const res = await submit(first).expect(201);
    expect(res.body).toMatchObject({ licenseStatus: 'PENDING', licenseRejectReason: null });

    const p = await profile(first);
    expect(p).toMatchObject({ licenseStatus: 'PENDING', faceCheck: 'COMPUTED', faceSimilarity: 0.52, licenseRejectReason: null });
    expect(p.licenseFrontPath).toMatch(/^license-front-.+\.jpg$/);
    expect(p.licenseBackPath).toMatch(/^license-back-.+\.jpg$/);
    expect(p.selfiePath).toMatch(/^selfie-.+\.jpg$/);
    for (const name of await storedFiles(first)) expect(existsSync(join(uploads.dir, name!))).toBe(true);
    expect(p.licenseSubmittedAt).toBeInstanceOf(Date);

    expect(faceMatcher.analyze).toHaveBeenCalledTimes(1);
    const [selfie, front] = faceMatcher.analyze.mock.calls[0];
    expect(Buffer.isBuffer(selfie) && Buffer.isBuffer(front)).toBe(true);
    expect(selfie.toString()).toBe('photo de test selfie');
    expect(front.toString()).toBe('photo de test front');
  });

  it('refuse un selfie sans visage sans rien garder', async () => {
    faceMatcher.analyze.mockResolvedValueOnce({ status: 'NO_FACE_ON_SELFIE' });
    const before = countUploads();
    const res = await submit(rejected).expect(400);
    expect(res.body).toMatchObject({
      code: 'NO_FACE_ON_SELFIE',
      message: 'Aucun visage sur le selfie. Reprenez-le de face, bien éclairé, sans lunettes.',
    });
    expect(await profile(rejected)).toMatchObject({
      licenseStatus: 'NONE',
      licenseFrontPath: null,
      licenseBackPath: null,
      selfiePath: null,
      faceCheck: null,
    });
    expect(countUploads()).toBe(before);
  });

  it('refuse un selfie où apparaissent plusieurs personnes', async () => {
    faceMatcher.analyze.mockResolvedValueOnce({ status: 'MULTIPLE_FACES_ON_SELFIE' });
    const before = countUploads();
    const res = await submit(rejected).expect(400);
    expect(res.body).toMatchObject({ code: 'MULTIPLE_FACES_ON_SELFIE', message: 'Une seule personne doit apparaître sur le selfie.' });
    expect(countUploads()).toBe(before);
  });

  it('exige les trois photos', async () => {
    const before = countUploads();
    const res = await submit(rejected, ['front', 'selfie']).expect(400);
    expect(res.body.message).toBe('Ajoutez les trois photos : recto, verso et selfie.');
    expect(countUploads()).toBe(before);
    expect(faceMatcher.analyze).not.toHaveBeenCalled();
  });

  it('accepte un recto où aucun visage n’est trouvé, sans indice', async () => {
    faceMatcher.analyze.mockResolvedValueOnce({ status: 'NO_FACE_ON_LICENSE' });
    await submit(noFaceOnLicense).expect(201);
    expect(await profile(noFaceOnLicense)).toMatchObject({
      licenseStatus: 'PENDING',
      faceCheck: 'NO_FACE_ON_LICENSE',
      faceSimilarity: null,
    });
  });

  it('accepte le dossier quand le moteur est indisponible', async () => {
    faceMatcher.analyze.mockResolvedValueOnce({ status: 'UNAVAILABLE' });
    await submit(unavailable).expect(201);
    expect(await profile(unavailable)).toMatchObject({ licenseStatus: 'PENDING', faceCheck: 'UNAVAILABLE', faceSimilarity: null });
  });

  it('refuse un deuxième envoi pendant la vérification et supprime les photos reçues', async () => {
    const before = countUploads();
    const res = await submit(first).expect(409);
    expect(res.body).toMatchObject({ code: 'LICENSE_PENDING', message: 'Votre permis est déjà en cours de vérification.' });
    expect(countUploads()).toBe(before);
    expect(faceMatcher.analyze).not.toHaveBeenCalled();
  });

  it('ne garde qu’un seul de deux envois simultanés, sans fichier orphelin', async () => {
    faceMatcher.analyze.mockResolvedValue({ status: 'COMPUTED', similarity: 0.41 });
    const before = countUploads();
    const results = await Promise.all([submit(racer), submit(racer)]);
    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
    expect(results.find((r) => r.status === 409)?.body.code).toBe('LICENSE_PENDING');
    for (const name of await storedFiles(racer)) expect(existsSync(join(uploads.dir, name!))).toBe(true);
    expect(countUploads()).toBe(before + 3);
  });

  it('refuse l’envoi d’un client', async () => {
    const before = countUploads();
    await submit(client).expect(403);
    expect(countUploads()).toBe(before);
  });
});
