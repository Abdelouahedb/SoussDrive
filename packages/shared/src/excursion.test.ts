import { describe, expect, it } from 'vitest';
import {
  busyWindow,
  conflictsWithExcursion,
  defaultReturnAt,
  driverTarget,
  excursionStep,
  locationVisibleToClient,
  returnWindow,
} from './excursion.js';
import { DEFAULT_PRICING, minPriceFor } from './pricing.js';
import { createRequestSchema } from './schemas.js';

const at = (iso: string) => new Date(iso);
const base = { status: 'IN_PROGRESS', tripType: 'ROUND_TRIP', departureAt: at('2026-12-12T09:00:00Z'),
  returnAt: at('2026-12-12T16:00:00Z'), arrivedAt: null, returnStartedAt: null, durationMin: 48, distanceKm: 37 } as const;

describe('excursion', () => {
  it('double la distance pour le prix minimum', () => {
    expect(minPriceFor(37, 'ONE_WAY', 'CAR', DEFAULT_PRICING).minPriceMad).toBe(36);
    expect(minPriceFor(37, 'ROUND_TRIP', 'CAR', DEFAULT_PRICING).minPriceMad).toBe(72);
    expect(minPriceFor(3, 'ROUND_TRIP', 'CAR', DEFAULT_PRICING).minPriceMad).toBe(10); // prix plancher
  });
  it('borne l’heure de retour', () => {
    const w = returnWindow('2026-12-12T09:00:00Z', 48);
    expect(w.earliest.toISOString()).toBe('2026-12-12T10:18:00.000Z');
    expect(w.latest.toISOString()).toBe('2026-12-12T23:00:00.000Z');
  });
  it('propose un retour 3 h après l’arrivée, au quart d’heure', () => {
    expect(defaultReturnAt('2026-12-12T09:00:00Z', 48).toISOString()).toBe('2026-12-12T13:00:00.000Z');
    expect(defaultReturnAt('2026-12-12T20:00:00Z', 700).toISOString()).toBe('2026-12-13T10:00:00.000Z'); // ramené à la limite
  });
  it('déduit l’étape et la cible du conducteur', () => {
    expect(excursionStep(base)).toBe('outbound');
    expect(excursionStep({ ...base, arrivedAt: at('2026-12-12T10:00:00Z') })).toBe('atSpot');
    expect(excursionStep({ ...base, arrivedAt: at('2026-12-12T10:00:00Z'), returnStartedAt: at('2026-12-12T16:00:00Z') })).toBe('return');
    expect(excursionStep({ ...base, tripType: 'ONE_WAY' })).toBeNull();
    expect(driverTarget({ ...base, status: 'MATCHED' })).toBe('pickup');
    expect(driverTarget({ ...base, arrivedAt: at('2026-12-12T10:00:00Z') })).toBe('returnPickup');
  });
  it('cache la position pendant l’attente jusqu’à 30 min avant le retour', () => {
    const waiting = { ...base, arrivedAt: at('2026-12-12T10:00:00Z') };
    expect(locationVisibleToClient(waiting, at('2026-12-12T15:29:00Z'))).toBe(false);
    expect(locationVisibleToClient(waiting, at('2026-12-12T15:30:00Z'))).toBe(true);
    expect(locationVisibleToClient(base, at('2026-12-12T09:30:00Z'))).toBe(true);
  });
  it('calcule la plage d’occupation', () => {
    const one = { ...base, tripType: 'ONE_WAY', returnAt: null, departureAt: at('2026-12-12T10:00:00Z'), durationMin: 30 } as const;
    expect(busyWindow(one)).toEqual({ start: at('2026-12-12T09:00:00Z'), end: at('2026-12-12T10:30:00Z') });
    expect(busyWindow(base)).toEqual({ start: at('2026-12-12T08:00:00Z'), end: at('2026-12-12T16:48:00Z') });
    expect(busyWindow({ ...one, durationMin: null, distanceKm: 25 }).end).toEqual(at('2026-12-12T10:30:00Z'));
  });
  it('interdit seulement les chevauchements avec une excursion', () => {
    const one = { ...base, tripType: 'ONE_WAY', returnAt: null, departureAt: at('2026-12-12T12:00:00Z'), durationMin: 30 } as const;
    expect(conflictsWithExcursion(base, one)).toBe(true);
    expect(conflictsWithExcursion(one, { ...one, departureAt: at('2026-12-12T12:10:00Z') })).toBe(false);
    expect(conflictsWithExcursion(base, { ...one, departureAt: at('2026-12-12T18:00:00Z') })).toBe(false);
  });
  it('valide l’heure de retour dans la demande', () => {
    const req = { clientRequestId: crypto.randomUUID(), origin: { label: 'Agadir', lat: 30.42, lng: -9.59 },
      destination: { label: 'Paradise Valley', lat: 30.59, lng: -9.52 }, departureAt: new Date(Date.now() + 3_600_000),
      vehicleType: 'CAR', seats: 1, priceMad: 80 };
    expect(createRequestSchema.safeParse({ ...req, tripType: 'ROUND_TRIP' }).success).toBe(false);
    expect(createRequestSchema.safeParse({ ...req, returnAt: new Date(Date.now() + 7_200_000) }).success).toBe(false);
    expect(createRequestSchema.parse(req).tripType).toBe('ONE_WAY');
  });
});
