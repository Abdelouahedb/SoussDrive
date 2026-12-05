// Compare deux photos avec le vrai moteur, pour régler les seuils sur de vraies photos.
// Usage : pnpm --filter api face:compare <selfie> <recto>
// Les photos restent sur votre machine : ne les commitez jamais.
import 'dotenv/config';
import { faceMatchLevel, faceMatchLevelLabel, faceMatchPercent } from '@soussdrive/shared';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { FaceAnalysis } from '../src/face/face-matcher.js';
import { OpenCvFaceMatcher } from '../src/face/opencv-face-matcher.js';

const STATUS_TEXT: Record<FaceAnalysis['status'], string> = {
  COMPUTED: 'un visage trouvé sur chaque photo',
  NO_FACE_ON_SELFIE: 'aucun visage sur le selfie',
  MULTIPLE_FACES_ON_SELFIE: 'plusieurs personnes sur le selfie',
  NO_FACE_ON_LICENSE: 'aucun visage sur le recto',
  UNAVAILABLE: 'moteur indisponible',
};

const [selfiePath, frontPath] = process.argv.slice(2);
if (!selfiePath || !frontPath) {
  console.error('Usage : pnpm --filter api face:compare <selfie> <recto>');
  process.exit(1);
}

const matcher = new OpenCvFaceMatcher(resolve(process.env.FACE_MODELS_DIR ?? 'models'));
if (!(await matcher.ready())) process.exit(1);

const [selfie, front] = await Promise.all([readFile(selfiePath), readFile(frontPath)]);
const started = performance.now();
const result = await matcher.analyze(selfie, front);
const ms = Math.round(performance.now() - started);

console.log(`Statut : ${result.status}, ${STATUS_TEXT[result.status]} (${ms} ms)`);
if (result.status === 'COMPUTED') {
  const level = faceMatchLevelLabel[faceMatchLevel(result.similarity)];
  console.log(`Similarité : ${result.similarity.toFixed(3)}`);
  console.log(`Indice : ${faceMatchPercent(result.similarity)} %, ressemblance ${level}`);
}
