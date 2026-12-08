import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { UPLOAD_ROOT } from '../users/uploads.js';

/** Photos des lieux (800 px et 1600 px), servies publiquement sous des noms aléatoires. */
export const SPOT_PHOTO_DIR = join(UPLOAD_ROOT, 'spots');
mkdirSync(SPOT_PHOTO_DIR, { recursive: true });

export const SPOT_FILE_RE = /^[0-9a-f-]{36}-(800|1600)\.jpg$/;

export const spotPhotoUrl = (file: string, size: 800 | 1600) => `/spots/photos/${file}-${size}.jpg`;

/**
 * Redimensionne une photo en 1600 px et 800 px (côté le plus long), orientée selon l'EXIF puis sans
 * aucune métadonnée (pas de GPS). Renvoie le nom de base commun aux deux fichiers.
 */
export async function processSpotPhoto(input: Buffer): Promise<string> {
  const file = randomUUID();
  try {
    for (const n of [1600, 800] as const) {
      await sharp(input)
        .rotate()
        .resize({ width: n, height: n, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 80 })
        .toFile(join(SPOT_PHOTO_DIR, `${file}-${n}.jpg`));
    }
  } catch (err) {
    await removeSpotPhotoFiles(file);
    throw err;
  }
  return file;
}

/** Supprime les deux fichiers d'une photo ; un fichier déjà absent n'est pas une erreur. */
export async function removeSpotPhotoFiles(file: string): Promise<void> {
  for (const n of [800, 1600] as const) await rm(join(SPOT_PHOTO_DIR, `${file}-${n}.jpg`), { force: true });
}
