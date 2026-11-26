import type { z } from 'zod';

/** Transforme les erreurs Zod en { "vehicle.seats": "message" } pour les afficher sous chaque champ. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.');
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
