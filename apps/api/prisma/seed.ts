/**
 * Données de démonstration. Comptes de test (mot de passe commun : « soussdrive123 ») :
 *   Admin       06 00 00 00 01
 *   Client      06 00 00 00 02  (Salma)
 *   Client      06 00 00 00 03  (Youssef)
 *   Conducteur  06 00 00 00 10  (Hassan, voiture, permis vérifié)
 *   Conducteur  06 00 00 00 11  (Brahim, moto, permis vérifié)
 *   Conducteur  06 00 00 00 12  (Karim, voiture, permis non envoyé)
 * Soldes prépayés de démonstration : Hassan 100 MAD, Brahim 5 MAD, Karim 0 MAD sur une base neuve.
 * Ces comptes ne servent qu'en développement : ne lancez pas ce script en production.
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { computeMinPrice, DEFAULT_PRICING, estimateRoadKm, SOUSS_PLACES } from '@soussdrive/shared';
import argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { DEMO_SPOTS } from '../src/spots/demo-spots.js';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
const PASSWORD = 'soussdrive123';

const place = (id: string) => {
  const p = SOUSS_PLACES.find((x) => x.id === id);
  if (!p) throw new Error(`Lieu inconnu : ${id}`);
  return p;
};

async function main() {
  const passwordHash = await argon2.hash(PASSWORD);

  await prisma.settings.upsert({ where: { id: 1 }, update: {}, create: { id: 1, ...DEFAULT_PRICING } });

  const upsertUser = (phone: string, fullName: string, role: 'CLIENT' | 'DRIVER' | 'ADMIN') =>
    prisma.user.upsert({
      where: { phone },
      update: {},
      create: { phone, fullName, role, passwordHash },
    });

  await upsertUser('+212600000001', 'Admin SoussDrive', 'ADMIN');
  const salma = await upsertUser('+212600000002', 'Salma Amrani', 'CLIENT');
  const youssef = await upsertUser('+212600000003', 'Youssef Idrissi', 'CLIENT');
  const hassan = await upsertUser('+212600000010', 'Hassan Ait Lahcen', 'DRIVER');
  const brahim = await upsertUser('+212600000011', 'Brahim Oubella', 'DRIVER');
  const karim = await upsertUser('+212600000012', 'Karim Bennani', 'DRIVER');

  const drivers = [
    { userId: hassan.id, vehicleType: 'CAR' as const, vehicleModel: 'Dacia Logan', plate: '12345-A-40', seats: 4, licenseStatus: 'APPROVED' as const },
    { userId: brahim.id, vehicleType: 'MOTO' as const, vehicleModel: 'Yamaha Crypton', plate: '6789-B-40', seats: 1, licenseStatus: 'APPROVED' as const },
    { userId: karim.id, vehicleType: 'CAR' as const, vehicleModel: 'Renault Clio', plate: '24680-D-40', seats: 4, licenseStatus: 'NONE' as const },
  ];
  for (const d of drivers) {
    await prisma.driverProfile.upsert({ where: { userId: d.userId }, update: {}, create: d });
  }

  // Soldes prépayés de démonstration (en centimes), seulement si le conducteur n'a encore aucun mouvement.
  const topups = [
    { driverId: hassan.id, centimes: 10_000 },
    { driverId: brahim.id, centimes: 500 },
  ];
  for (const t of topups) {
    if ((await prisma.walletEntry.count({ where: { driverId: t.driverId } })) > 0) continue;
    await prisma.$transaction(async (tx) => {
      const updated = await tx.driverProfile.update({
        where: { userId: t.driverId },
        data: { balanceCentimes: { increment: t.centimes } },
        select: { balanceCentimes: true },
      });
      await tx.walletEntry.create({
        data: {
          driverId: t.driverId,
          kind: 'TOPUP',
          amountCentimes: t.centimes,
          balanceAfterCentimes: updated.balanceCentimes,
          note: 'Recharge de démonstration',
        },
      });
    });
  }

  if ((await prisma.rideRequest.count()) === 0) {
    const inHours = (h: number) => new Date(Date.now() + h * 3_600_000);
    const demo = [
      { client: salma.id, from: 'agadir-universite', to: 'taroudant', vehicle: 'CAR' as const, seats: 2, at: inHours(3), extra: 10 },
      { client: youssef.id, from: 'inezgane', to: 'agadir-aeroport', vehicle: 'CAR' as const, seats: 1, at: inHours(5), extra: 0 },
      { client: salma.id, from: 'ait-melloul', to: 'agadir', vehicle: 'MOTO' as const, seats: 1, at: inHours(1), extra: 5 },
      { client: youssef.id, from: 'taroudant', to: 'ouled-teima', vehicle: 'CAR' as const, seats: 3, at: inHours(26), extra: 15 },
    ];
    for (const r of demo) {
      const a = place(r.from);
      const b = place(r.to);
      const distanceKm = estimateRoadKm(a, b);
      const { minPriceMad } = computeMinPrice(distanceKm, r.vehicle, DEFAULT_PRICING);
      await prisma.rideRequest.create({
        data: {
          clientRequestId: randomUUID(),
          clientId: r.client,
          originLabel: a.name,
          originLat: a.lat,
          originLng: a.lng,
          destLabel: b.name,
          destLat: b.lat,
          destLng: b.lng,
          departureAt: r.at,
          vehicleType: r.vehicle,
          seats: r.seats,
          distanceKm,
          minPriceMad,
          priceMad: minPriceMad + r.extra,
        },
      });
    }
  }

  // Lieux de « Découvrir le Souss » : créés seulement sur une base qui n'a encore aucun lieu, pour ne
  // jamais recréer un lieu que l'admin a supprimé. Masqués, rang = position dans la liste ; les photos et
  // la publication viennent de « pnpm --filter api spots:photos ».
  if ((await prisma.spot.count()) === 0) {
    for (const [i, s] of DEMO_SPOTS.entries()) {
      const { commons: _commons, ...fields } = s;
      await prisma.spot.create({ data: { ...fields, rank: i + 1, published: false } });
    }
  }

  console.log('Données de démonstration prêtes. Mot de passe des comptes de test :', PASSWORD);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
