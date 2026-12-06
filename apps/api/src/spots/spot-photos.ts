import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { UPLOAD_ROOT } from '../users/uploads.js';

/** Photos des lieux (800 px et 1600 px), servies publiquement sous des noms aléatoires. */
export const SPOT_PHOTO_DIR = join(UPLOAD_ROOT, 'spots');
mkdirSync(SPOT_PHOTO_DIR, { recursive: true });

export const SPOT_FILE_RE = /^[0-9a-f-]{36}-(800|1600)\.jpg$/;

export const spotPhotoUrl = (file: string, size: 800 | 1600) => `/spots/photos/${file}-${size}.jpg`;
