import { describe, expect, it } from 'vitest';
import { fromCentimes, requiredBalanceCentimes, toCentimes } from './wallet.js';
import { adjustWalletSchema, topUpSchema } from './schemas.js';

describe('solde prépayé', () => {
  it('convertit en centimes sans erreur d’arrondi', () => {
    expect(toCentimes(8.8)).toBe(880);
    expect(toCentimes(0.1 + 0.2)).toBe(30);
    expect(fromCentimes(-3730)).toBe(-37.3);
  });
  it('calcule le solde exigé pour une course', () => {
    expect(requiredBalanceCentimes(88, 0.1)).toBe(880);
    expect(requiredBalanceCentimes(200, 0.1)).toBe(2000);
    expect(requiredBalanceCentimes(201, 0.1)).toBe(2010);
  });
  it('valide une recharge', () => {
    const key = '3f0c8a4e-2b7d-4c1e-9a5f-1d2e3f4a5b6c';
    expect(topUpSchema.safeParse({ amountMad: 50, idempotencyKey: key }).success).toBe(true);
    for (const amountMad of [19, 1001, 50.5]) {
      expect(topUpSchema.safeParse({ amountMad, idempotencyKey: key }).success).toBe(false);
    }
    expect(topUpSchema.safeParse({ amountMad: 50, idempotencyKey: 'pas-un-uuid' }).success).toBe(false);
  });
  it('valide un ajustement de l’admin', () => {
    expect(adjustWalletSchema.safeParse({ amountMad: -20, note: 'Correction' }).success).toBe(true);
    expect(adjustWalletSchema.safeParse({ amountMad: 0, note: 'Correction' }).success).toBe(false);
    expect(adjustWalletSchema.safeParse({ amountMad: 5001, note: 'Correction' }).success).toBe(false);
    expect(adjustWalletSchema.safeParse({ amountMad: 10.555, note: 'Correction' }).success).toBe(false);
    // 10.55 * 100 = 1055.0000000000002 en virgule flottante : doit rester accepté.
    expect(adjustWalletSchema.safeParse({ amountMad: 10.55, note: 'Correction' }).success).toBe(true);
    expect(adjustWalletSchema.safeParse({ amountMad: 10, note: 'ab' }).success).toBe(false);
  });
  it('refuse un montant non nul qui vaut zéro centime', () => {
    expect(adjustWalletSchema.safeParse({ amountMad: 1e-9, note: 'Correction' }).success).toBe(false);
    expect(adjustWalletSchema.safeParse({ amountMad: -1e-9, note: 'Correction' }).success).toBe(false);
  });
});
