import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { diskStorage } from 'multer';
import { config } from '../config.js';

export const UPLOAD_ROOT = resolve(config.uploadDir);
mkdirSync(UPLOAD_ROOT, { recursive: true });

const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic']);

/**
 * Photos de permis : enregistrées hors du dossier public, sous un nom aléatoire.
 * Seul un administrateur peut les relire (route /admin/users/:id/license).
 */
export const licenseUploadOptions = {
  storage: diskStorage({
    destination: UPLOAD_ROOT,
    filename: (_req, file, cb) => cb(null, `license-${randomUUID()}${extname(file.originalname).toLowerCase() || '.jpg'}`),
  }),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  fileFilter: (_req: unknown, file: Express.Multer.File, cb: (e: Error | null, ok: boolean) => void) => {
    if (ALLOWED.has(file.mimetype)) cb(null, true);
    else cb(new BadRequestException('Envoyez une photo au format JPEG, PNG, WEBP ou HEIC.'), false);
  },
};
