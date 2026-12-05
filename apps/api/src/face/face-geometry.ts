/**
 * Géométrie du visage, sans OpenCV : choix du visage détecté, alignement sur le modèle de SFace
 * et comparaison de deux empreintes. Ce sont des fonctions pures, testées à part.
 */

export type Point = readonly [number, number];

/** Une détection de YuNet : la boîte, les cinq points du visage et le score de confiance. */
export interface DetectedFace {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Œil droit, œil gauche, bout du nez, coin droit puis coin gauche de la bouche. */
  landmarks: Point[];
  score: number;
}

/**
 * Position des cinq points dans le visage aligné de 112 × 112 attendu par SFace
 * (FaceRecognizerSF::alignCrop, modules/objdetect/src/face_recognize.cpp d'OpenCV).
 */
export const SFACE_TEMPLATE: readonly Point[] = [
  [38.2946, 51.6963],
  [73.5318, 51.5014],
  [56.0252, 71.7366],
  [41.5493, 92.3655],
  [70.7299, 92.2041],
];

/** Score minimal d'une détection sur le selfie, pris en direct et de près. */
export const SELFIE_MIN_SCORE = 0.8;
/** Score minimal sur le recto : la photo imprimée sur la carte est petite et moins nette. */
export const LICENSE_MIN_SCORE = 0.6;
/** Sur le selfie, un deuxième visage qui atteint cette part de la surface du plus grand le rend invalide. */
export const SECOND_FACE_RATIO = 0.5;
/** Deux boîtes qui se recouvrent au moins à ce point (surface commune sur surface réunie) sont le même visage. */
const SAME_FACE_OVERLAP = 0.5;

/**
 * Similitude (rotation, échelle uniforme et translation) qui envoie au mieux `src` sur `dst`
 * au sens des moindres carrés. C'est le même optimum que l'algorithme d'Umeyama,
 * qu'OpenCV utilise dans getSimilarityTransformMatrix.
 * Renvoie la matrice 2 × 3 ligne par ligne : [a, −b, tx, b, a, ty].
 */
export function similarityTransform(
  src: readonly Point[],
  dst: readonly Point[],
): [number, number, number, number, number, number] {
  const n = src.length;
  if (n === 0 || n !== dst.length) throw new Error('Il faut autant de points sources que de points cibles.');
  const [sx, sy] = mean(src);
  const [dx, dy] = mean(dst);
  let dot = 0;
  let cross = 0;
  let norm = 0;
  src.forEach(([px, py], i) => {
    const [qx, qy] = dst[i];
    const x = px - sx;
    const y = py - sy;
    const u = qx - dx;
    const v = qy - dy;
    dot += x * u + y * v;
    cross += x * v - y * u;
    norm += x * x + y * y;
  });
  if (norm === 0) throw new Error('Les points sources sont tous confondus.');
  const a = dot / norm;
  const b = cross / norm;
  return [a, -b, dx - (a * sx - b * sy), b, a, dy - (b * sx + a * sy)];
}

function mean(points: readonly Point[]): Point {
  let x = 0;
  let y = 0;
  for (const [px, py] of points) {
    x += px;
    y += py;
  }
  return [x / points.length, y / points.length];
}

/** Similarité cosinus : les deux vecteurs sont normalisés, puis multipliés (FR_COSINE d'OpenCV). */
export function cosineSimilarity(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length) throw new Error('Les deux vecteurs doivent avoir la même taille.');
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / Math.sqrt(na * nb);
}

/**
 * Choisit le visage à comparer : toujours le plus grand.
 * Sur le selfie, un deuxième visage presque aussi grand signale une autre personne : 'MULTIPLE'.
 * Sur le recto, la carte peut porter un second portrait plus petit : on l'ignore.
 */
export function pickFace(faces: readonly DetectedFace[], kind: 'selfie' | 'license'): DetectedFace | 'NONE' | 'MULTIPLE' {
  if (faces.length === 0) return 'NONE';
  const [largest, second] = [...faces].sort((p, q) => q.w * q.h - p.w * p.h);
  if (kind === 'selfie' && second && second.w * second.h >= SECOND_FACE_RATIO * largest.w * largest.h) return 'MULTIPLE';
  return largest;
}

/**
 * Réunit les visages trouvés sur deux copies de l'image, de tailles différentes.
 * Un visage vu sur les deux n'est gardé qu'une fois, tel que la première liste le donne.
 */
export function mergeFaces(first: readonly DetectedFace[], second: readonly DetectedFace[]): DetectedFace[] {
  return [...first, ...second.filter((face) => first.every((seen) => overlap(seen, face) < SAME_FACE_OVERLAP))];
}

/** Surface commune de deux boîtes, divisée par la surface qu'elles couvrent ensemble. */
function overlap(a: DetectedFace, b: DetectedFace): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  const common = w * h;
  return common / (a.w * a.h + b.w * b.h - common);
}
