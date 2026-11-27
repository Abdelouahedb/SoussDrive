import { BadRequestException } from '@nestjs/common';
import { CHAT_VIDEO_MAX_MB } from '@soussdrive/shared';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import { diskStorage } from 'multer';
import { UPLOAD_ROOT } from '../users/uploads.js';

/** Photos et vidéos de la messagerie : hors du dossier public, sous un nom aléatoire. */
export const CHAT_UPLOAD_DIR = join(UPLOAD_ROOT, 'chat');
mkdirSync(CHAT_UPLOAD_DIR, { recursive: true });

export const CHAT_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
export const CHAT_VIDEO_TYPES = new Set(['video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp']);

const DEFAULT_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'video/mp4': '.mp4',
  'video/quicktime': '.mov',
  'video/webm': '.webm',
  'video/3gpp': '.3gp',
};

export const chatUploadOptions = {
  storage: diskStorage({
    destination: CHAT_UPLOAD_DIR,
    filename: (_req, file, cb) =>
      cb(null, `${randomUUID()}${extname(file.originalname).toLowerCase() || DEFAULT_EXT[file.mimetype] || ''}`),
  }),
  // La limite des photos (plus basse) est vérifiée après l'envoi, dans le service.
  limits: { fileSize: CHAT_VIDEO_MAX_MB * 1024 * 1024, files: 1 },
  fileFilter: (_req: unknown, file: Express.Multer.File, cb: (e: Error | null, ok: boolean) => void) => {
    if (CHAT_IMAGE_TYPES.has(file.mimetype) || CHAT_VIDEO_TYPES.has(file.mimetype)) cb(null, true);
    else cb(new BadRequestException('Envoyez une photo (JPEG, PNG, WEBP, HEIC) ou une vidéo (MP4, MOV).'), false);
  },
};
