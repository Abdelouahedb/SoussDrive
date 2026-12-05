import { describe, expect, it } from 'vitest';
import { computeMinPrice, DEFAULT_PRICING, estimateRoadKm, haversineKm, splitFare } from './pricing.js';
import { createRequestSchema, messagePreview, phoneSchema, pushTokenSchema } from './schemas.js';
import { SOUSS_PLACES } from './places.js';
import { canStartRide, expiryCutoffs } from './rules.js';

describe('computeMinPrice', () => {
  it('calcule le coût carburant d’une voiture et applique le coefficient', () => {
    // 100 km × 6,5 L/100 × 11,5 MAD = 74,75 MAD ; × 1,3 = 97,175 → 98 MAD
    const r = computeMinPrice(100, 'CAR', DEFAULT_PRICING);
    expect(r.litres).toBe(6.5);
    expect(r.fuelCostMad).toBe(74.75);
    expect(r.minPriceMad).toBe(98);
  });

  it('utilise l’essence et la consommation moto pour une moto', () => {
    // 100 km × 3 L/100 × 13,5 = 40,5 ; × 1,3 = 52,65 → 53
    expect(computeMinPrice(100, 'MOTO', DEFAULT_PRICING).minPriceMad).toBe(53);
  });

  it('ne descend jamais sous le prix plancher', () => {
    expect(computeMinPrice(1, 'CAR', DEFAULT_PRICING).minPriceMad).toBe(DEFAULT_PRICING.carBaseFareMad);
    expect(computeMinPrice(0, 'MOTO', DEFAULT_PRICING).minPriceMad).toBe(DEFAULT_PRICING.motoBaseFareMad);
  });

  it('suit une hausse du prix du gasoil', () => {
    const cheap = computeMinPrice(80, 'CAR', DEFAULT_PRICING).minPriceMad;
    const expensive = computeMinPrice(80, 'CAR', { ...DEFAULT_PRICING, dieselPriceMad: 15 }).minPriceMad;
    expect(expensive).toBeGreaterThan(cheap);
  });

  it('refuse une distance négative', () => {
    expect(() => computeMinPrice(-1, 'CAR', DEFAULT_PRICING)).toThrow(RangeError);
  });
});

describe('distances', () => {
  const agadir = SOUSS_PLACES.find((p) => p.id === 'agadir')!;
  const taroudant = SOUSS_PLACES.find((p) => p.id === 'taroudant')!;

  it('Agadir–Taroudant fait environ 70 km à vol d’oiseau', () => {
    const d = haversineKm(agadir, taroudant);
    expect(d).toBeGreaterThan(65);
    expect(d).toBeLessThan(75);
  });

  it('l’estimation routière est plus longue que la ligne droite', () => {
    expect(estimateRoadKm(agadir, taroudant)).toBeGreaterThan(haversineKm(agadir, taroudant));
  });
});

describe('splitFare', () => {
  it('sépare commission et gain du conducteur', () => {
    expect(splitFare(120, 0.1)).toEqual({ commissionMad: 12, driverEarningMad: 108 });
  });
});

describe('schémas', () => {
  it('normalise un numéro marocain', () => {
    expect(phoneSchema.parse('06 12 34 56 78')).toBe('+212612345678');
    expect(phoneSchema.parse('+212712345678')).toBe('+212712345678');
    expect(phoneSchema.safeParse('0112345678').success).toBe(false);
  });

  it('refuse plus d’une place en moto et une date passée', () => {
    const base = {
      clientRequestId: '6f1d4c1e-8a0b-4a57-9d3c-1f0e2a3b4c5d',
      origin: { label: 'Agadir', lat: 30.42, lng: -9.59 },
      destination: { label: 'Taroudant', lat: 30.47, lng: -8.87 },
      departureAt: new Date(Date.now() + 3600_000).toISOString(),
      vehicleType: 'MOTO' as const,
      seats: 1,
      priceMad: 60,
    };
    expect(createRequestSchema.safeParse(base).success).toBe(true);
    expect(createRequestSchema.safeParse({ ...base, seats: 2 }).success).toBe(false);
    expect(
      createRequestSchema.safeParse({ ...base, departureAt: new Date(Date.now() - 86_400_000).toISOString() })
        .success,
    ).toBe(false);
  });
});

describe('notifications', () => {
  it('résume un message selon son type', () => {
    expect(messagePreview('TEXT', 'Je suis devant la fac')).toBe('Je suis devant la fac');
    expect(messagePreview('IMAGE', '')).toBe('Photo');
    expect(messagePreview('VIDEO', '')).toBe('Vidéo');
    expect(messagePreview('LOCATION', 'Rue Habbous, Agadir')).toBe('Position partagée');
    const long = messagePreview('TEXT', 'a'.repeat(300));
    expect(long.length).toBe(118);
    expect(long.endsWith('…')).toBe(true);
  });

  it('accepte seulement un vrai jeton Expo', () => {
    expect(pushTokenSchema.safeParse({ token: 'ExponentPushToken[abc123]' }).success).toBe(true);
    expect(pushTokenSchema.safeParse({ token: 'ExpoPushToken[abc123]', platform: 'ios' }).success).toBe(true);
    expect(pushTokenSchema.safeParse({ token: 'n-importe-quoi' }).success).toBe(false);
  });
});

describe('règles de temps', () => {
  it('autorise le démarrage 1 h avant le départ, pas avant', () => {
    const departure = new Date('2026-12-06T10:00:00Z');
    expect(canStartRide(departure, new Date('2026-12-06T08:59:00Z'))).toBe(false);
    expect(canStartRide(departure, new Date('2026-12-06T09:00:00Z'))).toBe(true);
    expect(canStartRide(departure, new Date('2026-12-06T12:00:00Z'))).toBe(true);
  });

  it('calcule les dates limites d’expiration', () => {
    const now = new Date('2026-12-06T12:00:00Z');
    const c = expiryCutoffs(now);
    expect(c.openDepartedBefore.toISOString()).toBe('2026-12-06T11:00:00.000Z');
    expect(c.matchedDepartedBefore.toISOString()).toBe('2026-12-06T06:00:00.000Z');
    expect(c.completedBefore.toISOString()).toBe('2026-12-05T12:00:00.000Z');
  });
});
