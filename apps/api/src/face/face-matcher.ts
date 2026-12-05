/**
 * Résultat de la comparaison du selfie avec le recto du permis.
 * La similarité est un cosinus entre −1 et 1 ; elle n'existe que si les deux visages ont été trouvés.
 */
export type FaceAnalysis =
  | { status: 'COMPUTED'; similarity: number }
  | { status: 'NO_FACE_ON_LICENSE' }
  | { status: 'NO_FACE_ON_SELFIE' }
  | { status: 'MULTIPLE_FACES_ON_SELFIE' }
  | { status: 'UNAVAILABLE' };

/**
 * Moteur de comparaison des visages, fourni par FaceModule.
 * Les tests e2e le remplacent par un faux avec overrideProvider.
 */
export abstract class FaceMatcher {
  abstract analyze(selfie: Buffer, front: Buffer): Promise<FaceAnalysis>;
}
