/**
 * Indice de ressemblance entre le visage du selfie et celui du recto du permis.
 * La similarité vient de SFace (OpenCV) : c'est un cosinus entre −1 et 1.
 * L'échelle en pourcentage est un choix de lisibilité, ce n'est pas une probabilité.
 */

/** Seuil publié par OpenCV pour SFace : à partir de 0,363, même personne (99,60 % sur LFW). */
export const FACE_MATCH_THRESHOLD = 0.363;
/** En dessous de ce seuil, la ressemblance est faible. */
export const FACE_DOUBTFUL_THRESHOLD = 0.25;
/** Similarité affichée comme 100 %. */
export const FACE_FULL_SCALE = 0.6;

export type FaceMatchLevel = 'STRONG' | 'DOUBTFUL' | 'WEAK';

/** Indice en pourcentage : le seuil d'OpenCV (0,363) tombe à 61 %. */
export function faceMatchPercent(similarity: number): number {
  const ratio = Math.min(Math.max(similarity / FACE_FULL_SCALE, 0), 1);
  return Math.round(ratio * 100);
}

export function faceMatchLevel(similarity: number): FaceMatchLevel {
  if (similarity >= FACE_MATCH_THRESHOLD) return 'STRONG';
  if (similarity >= FACE_DOUBTFUL_THRESHOLD) return 'DOUBTFUL';
  return 'WEAK';
}

export const faceMatchLevelLabel: Record<FaceMatchLevel, string> = {
  STRONG: 'forte',
  DOUBTFUL: 'douteuse',
  WEAK: 'faible',
};

/** Légende affichée sous l'indice, sur la carte de l'admin. */
export const FACE_MATCH_CAPTION =
  'Indice calculé par OpenCV. À partir de 61 %, c’est probablement la même personne. C’est vous qui décidez.';
