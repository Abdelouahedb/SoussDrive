import { describe, expect, it } from 'vitest';
import { faceMatchLevel, faceMatchPercent } from './face-match.js';
import { reviewLicenseSchema } from './schemas.js';

describe('indice de ressemblance', () => {
  it('ramène le seuil d’OpenCV à 61 %', () => {
    expect(faceMatchPercent(0.363)).toBe(61);
    expect(faceMatchPercent(0.3629)).toBe(60);
    expect(faceMatchPercent(0.05)).toBe(8);
    expect(faceMatchPercent(0.6)).toBe(100);
    expect(faceMatchPercent(0.9)).toBe(100);
    expect(faceMatchPercent(-0.2)).toBe(0);
  });
  it('classe la ressemblance en trois niveaux', () => {
    expect(faceMatchLevel(0.363)).toBe('STRONG');
    expect(faceMatchLevel(0.3629)).toBe('DOUBTFUL');
    expect(faceMatchLevel(0.25)).toBe('DOUBTFUL');
    expect(faceMatchLevel(0.2499)).toBe('WEAK');
  });
});

describe('décision sur un permis', () => {
  it('exige un motif connu pour un refus', () => {
    expect(reviewLicenseSchema.safeParse({ decision: 'APPROVED' }).success).toBe(true);
    expect(reviewLicenseSchema.safeParse({ decision: 'REJECTED', reason: 'FACE_MISMATCH' }).success).toBe(true);
    expect(reviewLicenseSchema.safeParse({ decision: 'REJECTED' }).success).toBe(false);
    expect(reviewLicenseSchema.safeParse({ decision: 'REJECTED', reason: 'AUTRE' }).success).toBe(false);
  });
});
