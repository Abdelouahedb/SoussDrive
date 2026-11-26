import { type INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { MailService } from '../src/mail/mail.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

/** Faux service d'e-mail : garde le dernier code envoyé à chaque adresse. */
class FakeMail {
  codes = new Map<string, string>();
  async sendVerificationCode(to: string, _name: string, code: string) {
    this.codes.set(to, code);
  }
}

describe('Vérification de l’adresse e-mail (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const mail = new FakeMail();
  const run = Date.now().toString().slice(-7);
  const created: string[] = [];

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailService)
      .useValue(mail)
      .compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: created } } });
    await app.close();
  });

  const waitForCode = async (email: string) => {
    for (let i = 0; i < 50 && !mail.codes.has(email); i++) await new Promise((r) => setTimeout(r, 20));
    return mail.codes.get(email)!;
  };

  it('envoie un code à l’inscription et le badge apparaît après vérification', async () => {
    const http = () => request(app.getHttpServer());
    const email = `test${run}@exemple.ma`;
    const reg = await http()
      .post('/auth/register')
      .send({ fullName: 'Test Email', phone: `+2126${run.slice(-6)}91`, email, password: 'motdepasse1', role: 'CLIENT' })
      .expect(201);
    created.push(reg.body.user.id);
    expect(reg.body.user.emailVerified).toBe(false);
    const auth = { Authorization: `Bearer ${reg.body.accessToken}` };

    const code = await waitForCode(email);
    expect(code).toMatch(/^\d{6}$/);

    // Le code n'est pas stocké en clair.
    const row = await prisma.user.findUniqueOrThrow({ where: { id: reg.body.user.id } });
    expect(row.emailCodeHash).not.toContain(code);

    // Renvoi trop rapide refusé.
    await http().post('/users/me/email/send-code').set(auth).expect(429);

    // Mauvais code : message avec le nombre d'essais restants.
    const wrong = code === '000000' ? '111111' : '000000';
    const bad = await http().post('/users/me/email/verify').set(auth).send({ code: wrong }).expect(400);
    expect(bad.body.message).toMatch(/4 essais/);
    await http().post('/users/me/email/verify').set(auth).send({ code: 'abc' }).expect(400);

    const ok = await http().post('/users/me/email/verify').set(auth).send({ code }).expect(200);
    expect(ok.body.emailVerified).toBe(true);
    await http().post('/users/me/email/send-code').set(auth).expect(409);

    // Changer d'adresse retire le badge et envoie un nouveau code.
    const email2 = `autre${run}@exemple.ma`;
    const upd = await http().patch('/users/me').set(auth).send({ email: email2 }).expect(200);
    expect(upd.body.emailVerified).toBe(false);
    expect(await waitForCode(email2)).toMatch(/^\d{6}$/);
  });

  it('bloque après 5 mauvais essais', async () => {
    const http = () => request(app.getHttpServer());
    const email = `essais${run}@exemple.ma`;
    const reg = await http()
      .post('/auth/register')
      .send({ fullName: 'Test Essais', phone: `+2126${run.slice(-6)}92`, email, password: 'motdepasse1', role: 'CLIENT' })
      .expect(201);
    created.push(reg.body.user.id);
    const auth = { Authorization: `Bearer ${reg.body.accessToken}` };
    const code = await waitForCode(email);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) await http().post('/users/me/email/verify').set(auth).send({ code: wrong }).expect(400);
    // Même le bon code est refusé : il faut en redemander un.
    await http().post('/users/me/email/verify').set(auth).send({ code }).expect(429);
  });
});
