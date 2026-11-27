import type { AuthResponse, LoginInput, MeDto, RegisterInput } from '@soussdrive/shared';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, refreshSession, session } from '@/lib/api';
import { unregisterPushToken } from '@/lib/push-token';

interface AuthState {
  user: MeDto | null;
  /** Vrai tant que la session enregistrée n'a pas été vérifiée au démarrage. */
  restoring: boolean;
  signIn(input: LoginInput): Promise<void>;
  signUp(input: RegisterInput): Promise<void>;
  signOut(): Promise<void>;
  setUser(user: MeDto): void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<MeDto | null>(null);
  const [restoring, setRestoring] = useState(true);
  const queryClient = useQueryClient();

  const finish = useCallback(async (auth: AuthResponse) => {
    await session.save(auth);
    setUser(auth.user);
  }, []);

  const signOut = useCallback(async () => {
    try {
      // D'abord retirer le jeton push, pendant que la session est encore valide.
      if (session.accessToken) await unregisterPushToken();
      if (session.accessToken) await api('/auth/logout', { method: 'POST' });
    } catch {
      // Déconnexion locale même si le serveur est injoignable.
    }
    await session.clear();
    queryClient.clear();
    setUser(null);
  }, [queryClient]);

  useEffect(() => {
    session.onExpired(() => {
      void session.clear();
      queryClient.clear();
      setUser(null);
    });
    refreshSession()
      .then((auth) => {
        if (auth) setUser(auth.user);
      })
      .finally(() => setRestoring(false));
  }, [queryClient]);

  const value = useMemo<AuthState>(
    () => ({
      user,
      restoring,
      signIn: async (input) => finish(await api<AuthResponse>('/auth/login', { body: input })),
      signUp: async (input) => finish(await api<AuthResponse>('/auth/register', { body: input })),
      signOut,
      setUser,
    }),
    [user, restoring, finish, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth doit être utilisé dans AuthProvider');
  return ctx;
}
