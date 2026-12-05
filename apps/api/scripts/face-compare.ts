// Compare deux photos avec le vrai moteur, pour régler les seuils sur de vraies photos.
// Usage : pnpm --filter api face:compare <selfie> <recto>
// Les photos restent sur votre machine : ne les commitez jamais.
import 'dotenv/config';
import { faceMatchLevel, faceMatchLevelLabel, faceMatchPercent } from '@soussdrive/shared';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { LICENSE_MIN_SCORE, SELFIE_MIN_SCORE } from '../src/face/face-geometry.js';
import type { FaceAnalysis } from '../src/face/face-matcher.js';
import { OpenCvFaceMatcher, type FaceInspection } from '../src/face/opencv-face-matcher.js';

const STATUS_TEXT: Record<FaceAnalysis['status'], string> = {
  COMPUTED: 'un visage trouvé sur chaque photo',
  NO_FACE_ON_SELFIE: 'aucun visage sur le selfie',
  MULTIPLE_FACES_ON_SELFIE: 'plusieurs personnes sur le selfie',
  NO_FACE_ON_LICENSE: 'aucun visage sur le recto',
  UNAVAILABLE: 'moteur indisponible',
};

/** « 2 visages : 412 × 520 px (score 0.91) ; 96 × 120 px (score 0.84) » */
function describeFaces(inspection: FaceInspection): string {
  if (inspection.status === 'UNAVAILABLE') return 'moteur indisponible';
  if (inspection.status === 'UNREADABLE') return 'image illisible';
  const { faces } = inspection;
  if (faces.length === 0) return 'aucun visage';
  const list = faces.map((f) => `${f.width} × ${f.height} px (score ${f.score.toFixed(2)})`).join(' ; ');
  return `${faces.length} visage${faces.length > 1 ? 's' : ''} : ${list}`;
}

const [selfiePath, frontPath] = process.argv.slice(2);
if (!selfiePath || !frontPath) {
  console.error('Usage : pnpm --filter api face:compare <selfie> <recto>');
  process.exit(1);
}

const matcher = new OpenCvFaceMatcher(resolve(process.env.FACE_MODELS_DIR ?? 'models'));
if (!(await matcher.ready())) process.exit(1);

const [selfie, front] = await Promise.all([readFile(selfiePath), readFile(frontPath)]);
console.log(
  `Visages trouvés (score ${LICENSE_MIN_SCORE} au moins ; le selfie demande ${SELFIE_MIN_SCORE}, tailles à l'échelle d'analyse) :`,
);
console.log(`  Selfie : ${describeFaces(await matcher.inspect(selfie))}`);
console.log(`  Recto : ${describeFaces(await matcher.inspect(front))}`);

const started = performance.now();
const result = await matcher.analyze(selfie, front);
const ms = Math.round(performance.now() - started);

console.log(`Statut : ${result.status}, ${STATUS_TEXT[result.status]} (${ms} ms)`);
if (result.status === 'COMPUTED') {
  const level = faceMatchLevelLabel[faceMatchLevel(result.similarity)];
  console.log(`Similarité : ${result.similarity.toFixed(3)}`);
  console.log(`Indice : ${faceMatchPercent(result.similarity)} %, ressemblance ${level}`);
}
