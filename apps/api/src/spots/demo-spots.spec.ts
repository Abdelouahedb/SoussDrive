import { isInSoussMassaBounds, spotInputSchema } from '@soussdrive/shared';
import { DEMO_SPOTS } from './demo-spots.js';

describe('DEMO_SPOTS', () => {
  it('propose 20 lieux valides, tous dans le Souss-Massa', () => {
    expect(DEMO_SPOTS).toHaveLength(20);
    for (const s of DEMO_SPOTS) {
      expect(spotInputSchema.safeParse(s).success, s.name).toBe(true);
      expect(isInSoussMassaBounds(s), s.name).toBe(true);
      expect(s.commons.length, s.name).toBeGreaterThan(0);
    }
    expect(new Set(DEMO_SPOTS.map((s) => s.name)).size).toBe(20);
    expect(DEMO_SPOTS.map((s) => s.name)).not.toContain('Mirleft');
  });

  it('n’utilise que des apostrophes typographiques dans les textes affichés', () => {
    for (const s of DEMO_SPOTS) {
      for (const text of [s.name, s.city, s.crowdNote, s.description]) {
        expect(text ?? '', s.name).not.toContain("'");
      }
    }
  });
});
