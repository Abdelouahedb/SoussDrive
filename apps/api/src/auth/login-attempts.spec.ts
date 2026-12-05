import { HttpException } from '@nestjs/common';
import { LOCK_MS, LoginAttempts, MAX_FAILED_LOGINS } from './login-attempts.js';

describe('LoginAttempts', () => {
  it('bloque un numéro après 5 échecs, sans toucher les autres', () => {
    let t = 0;
    const a = new LoginAttempts(() => t);
    for (let i = 0; i < MAX_FAILED_LOGINS; i++) a.fail('+212600000002');
    expect(() => a.assertAllowed('+212600000002')).toThrow(HttpException);
    expect(() => a.assertAllowed('+212600000003')).not.toThrow();
    t += LOCK_MS + 1;
    expect(() => a.assertAllowed('+212600000002')).not.toThrow();
  });

  it('remet le compteur à zéro après une connexion réussie', () => {
    const a = new LoginAttempts(() => 0);
    for (let i = 0; i < MAX_FAILED_LOGINS - 1; i++) a.fail('+212600000002');
    a.succeed('+212600000002');
    a.fail('+212600000002');
    expect(() => a.assertAllowed('+212600000002')).not.toThrow();
  });
});
