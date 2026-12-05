import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { diskStorage } from 'multer';
import { UPLOAD_ROOT } from '../users/uploads.js';

/** Les trois photos du dossier : recto et verso du permis, puis le selfie. */
export const LICENSE_FIELDS = [
  { name: 'front', maxCount: 1 },
  { name: 'back', maxCount: 1 },
  { name: 'selfie', maxCount: 1 },
];

export type LicenseFiles = {
  front?: Express.Multer.File[];
  back?: Express.Multer.File[];
  selfie?: Express.Multer.File[];
};

const PREFIX: Record<string, string> = { front: 'license-front', back: 'license-back', selfie: 'selfie' };

/** L'app convertit chaque photo en JPEG ; le HEIC n'est pas accepté, car sharp ne sait pas le lire. */
const EXTENSION: Record<string, string> = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

/**
 * Photos du dossier : enregistrées hors du dossier public, sous un nom aléatoire.
 * L'extension vient du type de l'image, jamais du nom envoyé par l'appareil.
 * Seul un administrateur peut les relire (route /admin/users/:id/license/:photo).
 */
export const licenseUploadOptions = {
  storage: diskStorage({
    destination: UPLOAD_ROOT,
    filename: (_req, file, cb) => cb(null, `${PREFIX[file.fieldname]}-${randomUUID()}${EXTENSION[file.mimetype]}`),
  }),
  limits: { fileSize: 8 * 1024 * 1024, files: 3 },
  fileFilter: (_req: unknown, file: Express.Multer.File, cb: (e: Error | null, ok: boolean) => void) => {
    if (file.mimetype in EXTENSION) cb(null, true);
    else cb(new BadRequestException('Envoyez des photos au format JPEG, PNG ou WEBP.'), false);
  },
};
