import { HttpException, HttpStatus } from '@nestjs/common';

/** Après 5 mots de passe faux pour un même numéro, ce numéro est bloqué 15 minutes. */
export const MAX_FAILED_LOGINS = 5;
export const LOCK_MS = 15 * 60_000;

/**
 * Compte les échecs de connexion par numéro de téléphone (en mémoire).
 * Contrairement à une limite par adresse IP, elle ne bloque pas tout le Wi-Fi de l'école
 * parce qu'une personne s'est trompée : seul le numéro visé est protégé.
 */
export class LoginAttempts {
  private readonly failures = new Map<string, { count: number; since: number }>();

  constructor(private readonly now: () => number = Date.now) {}

  /** Lève une erreur 429 si ce numéro est bloqué. */
  assertAllowed(phone: string): void {
    const f = this.current(phone);
    if (f && f.count >= MAX_FAILED_LOGINS) {
      const minutes = Math.ceil((f.since + LOCK_MS - this.now()) / 60_000);
      throw new HttpException(
        `Trop d’essais pour ce numéro. Réessayez dans ${minutes} min.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  fail(phone: string): void {
    const f = this.current(phone);
    this.failures.set(phone, f ? { count: f.count + 1, since: f.since } : { count: 1, since: this.now() });
  }

  succeed(phone: string): void {
    this.failures.delete(phone);
  }

  /** Échecs encore comptés (la fenêtre de 15 minutes part du premier échec). */
  private current(phone: string) {
    const f = this.failures.get(phone);
    if (f && this.now() - f.since > LOCK_MS) {
      this.failures.delete(phone);
      return undefined;
    }
    return f;
  }
}
