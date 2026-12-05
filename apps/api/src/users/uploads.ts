import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { config } from '../config.js';

/**
 * Dossier des fichiers envoyés (photos du permis, médias de la messagerie), hors du dossier public.
 * Les fichiers n'y portent que des noms aléatoires et ne sont servis que par des routes protégées.
 */
export const UPLOAD_ROOT = resolve(config.uploadDir);
mkdirSync(UPLOAD_ROOT, { recursive: true });
