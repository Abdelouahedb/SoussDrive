import type { AuthResponse } from '@soussdrive/shared';
import { API_URL } from './config';
import { storage } from './storage';

const REFRESH_KEY = 'soussdrive.refresh';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
  }
}

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
let onSessionExpired: (() => void) | null = null;

export const session = {
  get accessToken() {
    return accessToken;
  },
  async save(auth: AuthResponse) {
    accessToken = auth.accessToken;
    await storage.set(REFRESH_KEY, auth.refreshToken);
  },
  async clear() {
    accessToken = null;
    await storage.remove(REFRESH_KEY);
  },
  loadRefreshToken: () => storage.get(REFRESH_KEY),
  onExpired(cb: () => void) {
    onSessionExpired = cb;
  },
};

function messageFrom(body: unknown, status: number): string {
  const m = (body as { message?: unknown } | null)?.message;
  if (Array.isArray(m)) return m.map((x) => String(x).replace(/^[\w.]+: /, '')).join('\n');
  if (typeof m === 'string') return m;
  if (status >= 500) return 'Le serveur SoussDrive ne répond pas correctement. Réessayez dans un instant.';
  return 'La requête a échoué.';
}

/** Échange le jeton de rafraîchissement contre une nouvelle session. Un seul appel à la fois. */
export async function refreshSession(): Promise<AuthResponse | null> {
  const refreshToken = await storage.get(REFRESH_KEY);
  if (!refreshToken) return null;
  try {
    const res = await fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) await session.clear();
      return null;
    }
    const auth = (await res.json()) as AuthResponse;
    await session.save(auth);
    return auth;
  } catch {
    return null;
  }
}

type Options = { method?: string; body?: unknown; form?: FormData };

export async function api<T>(path: string, opts: Options = {}, retry = true): Promise<T> {
  const headers: Record<string, string> = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: opts.method ?? (opts.body || opts.form ? 'POST' : 'GET'),
      headers,
      body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    });
  } catch {
    throw new ApiError(0, 'Pas de connexion au serveur. Vérifiez votre connexion Internet.');
  }

  if (res.status === 401 && retry && !path.startsWith('/auth/')) {
    refreshing ??= refreshSession().then((a) => !!a).finally(() => (refreshing = null));
    if (await refreshing) return api<T>(path, opts, false);
    onSessionExpired?.();
  }

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const code = (body as { code?: unknown } | null)?.code;
    throw new ApiError(res.status, messageFrom(body, res.status), typeof code === 'string' ? code : undefined);
  }
  return body as T;
}
