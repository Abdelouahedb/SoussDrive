import { z } from 'zod';

/** Identifiant UUID dans l'URL : un identifiant mal formé renvoie 400 au lieu d'une erreur base de données. */
export const uuidParam = { schema: z.uuid('Identifiant invalide.') };
