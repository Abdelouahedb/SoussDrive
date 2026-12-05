import {
  cosineSimilarity,
  mergeFaces,
  pickFace,
  SFACE_TEMPLATE,
  similarityTransform,
  type DetectedFace,
  type Point,
} from './face-geometry.js';

function expectMatrix(actual: readonly number[], expected: readonly number[]) {
  expect(actual).toHaveLength(6);
  expected.forEach((v, i) => expect(actual[i]).toBeCloseTo(v, 6));
}

function face(w: number, h: number, x = 0, y = 0): DetectedFace {
  return { x, y, w, h, landmarks: [], score: 0.95 };
}

describe('similarityTransform', () => {
  it('donne l’identité quand les points sont déjà sur le modèle', () => {
    expectMatrix(similarityTransform(SFACE_TEMPLATE, SFACE_TEMPLATE), [1, 0, 0, 0, 1, 0]);
  });

  it('ramène sur le modèle un visage agrandi deux fois et déplacé', () => {
    const src: Point[] = SFACE_TEMPLATE.map(([x, y]) => [2 * x + 10, 2 * y + 20] as const);
    expectMatrix(similarityTransform(src, SFACE_TEMPLATE), [0.5, 0, -5, 0, 0.5, -10]);
  });

  it('ramène sur le modèle un visage tourné de 90°', () => {
    const src: Point[] = SFACE_TEMPLATE.map(([x, y]) => [-y, x] as const);
    expectMatrix(similarityTransform(src, SFACE_TEMPLATE), [0, 1, 0, -1, 0, 0]);
  });
});

describe('cosineSimilarity', () => {
  it('vaut 1, 0 ou −1 selon l’angle entre les vecteurs', () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1, 10);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 10);
    expect(cosineSimilarity([1, 0], [-1, 0])).toBeCloseTo(-1, 10);
  });

  it('ne dépend pas de la longueur des vecteurs', () => {
    expect(cosineSimilarity([1, 2, 3], [2, 4, 6])).toBeCloseTo(1, 10);
  });
});

describe('pickFace', () => {
  it('ne trouve rien dans une liste vide', () => {
    expect(pickFace([], 'selfie')).toBe('NONE');
    expect(pickFace([], 'license')).toBe('NONE');
  });

  it('garde le grand visage d’un selfie quand l’autre est petit (affiche, passant au loin)', () => {
    const big = face(100, 100);
    expect(pickFace([face(60, 60, 300, 0), big], 'selfie')).toBe(big);
  });

  it('refuse un selfie quand un deuxième visage fait au moins la moitié du premier', () => {
    expect(pickFace([face(100, 100), face(80, 80, 300, 0)], 'selfie')).toBe('MULTIPLE');
  });

  it('garde le plus grand visage du recto, même passé en second', () => {
    const big = face(50, 50, 200, 0);
    expect(pickFace([face(40, 40), big], 'license')).toBe(big);
  });
});

describe('mergeFaces', () => {
  it('ne garde qu’une fois un visage vu aux deux tailles, tel que la première liste le donne', () => {
    const seenAt640 = face(100, 120, 50, 40);
    const seenAt320 = face(104, 118, 48, 42);
    expect(mergeFaces([seenAt640], [seenAt320])).toEqual([seenAt640]);
  });

  it('ajoute les visages que la première liste n’a pas vus', () => {
    const near = face(100, 120, 50, 40);
    const closeUp = face(600, 700, 200, 300);
    expect(mergeFaces([near], [closeUp])).toEqual([near, closeUp]);
  });

  it('garde un petit visage posé sur un grand : ils se recouvrent à peine', () => {
    const big = face(400, 400);
    const small = face(50, 50, 300, 300);
    expect(mergeFaces([big], [small])).toEqual([big, small]);
  });
});
