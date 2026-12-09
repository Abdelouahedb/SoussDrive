import type {
  AdjustWalletInput,
  AdminSpotDto,
  AdminStatsDto,
  AdminUserDto,
  AdminWalletDto,
  CommissionDto,
  DriverEarningsDto,
  DriverOfferDto,
  DriverWalletRowDto,
  MessageDto,
  OfferDto,
  PricingSettings,
  PublicUserDto,
  QuoteDto,
  QuoteInput,
  ReviewDto,
  RideRequestDto,
  RouteDto,
  SpotInput,
  SpotDetailDto,
  SpotListDto,
  SpotUpdate,
  TopUpInput,
  WalletDto,
} from '@soussdrive/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

/** Les données se rafraîchissent aussi toutes les 30 s, au cas où le temps réel est coupé. */
const POLL = 30_000;

export const useMyRequests = () =>
  useQuery({
    queryKey: ['requests', 'mine'],
    queryFn: () => api<RideRequestDto[]>('/requests/mine'),
    refetchInterval: POLL,
  });

export const useFeed = (opts: { near?: string; lat?: number; lng?: number; sort?: 'departure' | 'distance' } = {}) =>
  useQuery({
    queryKey: ['requests', 'feed', opts],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (opts.near) qs.set('near', opts.near);
      if (opts.lat !== undefined && opts.lng !== undefined) {
        // Arrondi à ~100 m : la position n'a pas besoin d'être plus précise pour trier les demandes.
        qs.set('lat', opts.lat.toFixed(3));
        qs.set('lng', opts.lng.toFixed(3));
      }
      if (opts.sort) qs.set('sort', opts.sort);
      return api<RideRequestDto[]>(`/requests/feed?${qs.toString()}`);
    },
    refetchInterval: POLL,
    placeholderData: keepPreviousData,
  });

export const useDriverRides = () =>
  useQuery({
    queryKey: ['requests', 'driver'],
    queryFn: () => api<RideRequestDto[]>('/requests/driver'),
    refetchInterval: POLL,
  });

/** Historique des propositions du conducteur (tous statuts). */
export const useMyOffers = () =>
  useQuery({
    queryKey: ['offers', 'mine'],
    queryFn: () => api<DriverOfferDto[]>('/offers/mine'),
    refetchInterval: POLL,
  });

export const useRequest = (id: string) =>
  useQuery({
    queryKey: ['request', id],
    queryFn: () => api<RideRequestDto>(`/requests/${id}`),
    enabled: !!id,
    refetchInterval: POLL,
  });

export const useOffers = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: ['request', id, 'offers'],
    queryFn: () => api<OfferDto[]>(`/requests/${id}/offers`),
    enabled,
    refetchInterval: POLL,
  });

export const useMessages = (id: string) =>
  useQuery({
    queryKey: ['messages', id],
    queryFn: () => api<MessageDto[]>(`/requests/${id}/messages`),
    refetchInterval: 15_000,
  });

/** Profil public d'une personne (nom, note, véhicule, badges). */
export const usePublicProfile = (userId?: string) =>
  useQuery({
    queryKey: ['user', userId],
    queryFn: () => api<PublicUserDto>(`/users/${userId}`),
    enabled: !!userId,
  });

export const useReviews = (userId?: string) =>
  useQuery({
    queryKey: ['reviews', userId],
    queryFn: () => api<ReviewDto[]>(`/users/${userId}/reviews`),
    enabled: !!userId,
  });

export const useEarnings = (enabled: boolean) =>
  useQuery({ queryKey: ['earnings'], queryFn: () => api<DriverEarningsDto>('/users/me/earnings'), enabled });

export const useQuote = (input: QuoteInput | null) =>
  useQuery({
    queryKey: ['quote', input],
    queryFn: () => api<QuoteDto>('/pricing/quote', { body: input }),
    enabled: !!input,
    staleTime: 5 * 60_000,
  });

type Pt = { lat: number; lng: number };

/** Itinéraire routier réel (tracé, distance, durée) entre deux points. */
export const useRoute = (from: Pt | null | undefined, to: Pt | null | undefined) =>
  useQuery({
    queryKey: ['route', from?.lat, from?.lng, to?.lat, to?.lng],
    queryFn: () =>
      api<RouteDto>(
        `/geo/route?fromLat=${from!.lat}&fromLng=${from!.lng}&toLat=${to!.lat}&toLng=${to!.lng}`,
      ),
    enabled: !!from && !!to,
    staleTime: 30 * 60_000,
  });

/** Arrondi à ~100 m, comme l'API pour son cache des distances : la position bouge sans relancer la requête. */
const near = (n: number | undefined) => n?.toFixed(3);

/**
 * Lieux à découvrir, avec distance et prix minimum depuis `lat`/`lng`
 * (sans position, ou hors de la région : depuis le centre d'Agadir, `origin.isDefault`).
 */
export const useSpots = (q: { lat?: number; lng?: number; sort: 'popular' | 'near' }, enabled = true) => {
  const lat = near(q.lat);
  const lng = near(q.lng);
  return useQuery({
    queryKey: ['spots', 'list', q.sort, lat, lng],
    queryFn: () => {
      const qs = new URLSearchParams({ sort: q.sort });
      if (lat !== undefined && lng !== undefined) {
        qs.set('lat', lat);
        qs.set('lng', lng);
      }
      return api<SpotListDto>(`/spots?${qs.toString()}`);
    },
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
  });
};

/** Un lieu, avec ses deux prix minimum depuis `origin` (null : depuis le centre d'Agadir). */
export const useSpot = (id: string, origin: { lat: number; lng: number } | null) => {
  const lat = near(origin?.lat);
  const lng = near(origin?.lng);
  return useQuery({
    queryKey: ['spots', 'detail', id, lat, lng],
    queryFn: () =>
      api<SpotDetailDto>(`/spots/${id}${lat !== undefined && lng !== undefined ? `?lat=${lat}&lng=${lng}` : ''}`),
    enabled: !!id,
    staleTime: 5 * 60_000,
  });
};

export const usePricingSettings = () =>
  useQuery({ queryKey: ['pricing-settings'], queryFn: () => api<PricingSettings>('/pricing/settings') });

export const useAdminStats = () =>
  useQuery({ queryKey: ['admin', 'stats'], queryFn: () => api<AdminStatsDto>('/admin/stats'), refetchInterval: POLL });

export const useAdminUsers = (params: { role?: string; q?: string; pendingLicense?: boolean }) =>
  useQuery({
    queryKey: ['admin', 'users', params],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (params.role) qs.set('role', params.role);
      if (params.q) qs.set('q', params.q);
      if (params.pendingLicense) qs.set('pendingLicense', 'true');
      return api<AdminUserDto[]>(`/admin/users?${qs.toString()}`);
    },
    placeholderData: keepPreviousData,
  });

export const useAdminCommissions = () =>
  useQuery({ queryKey: ['admin', 'commissions'], queryFn: () => api<CommissionDto[]>('/admin/commissions') });

export const useWallet = (enabled = true) =>
  useQuery({ queryKey: ['wallet'], queryFn: () => api<WalletDto>('/wallet'), enabled, refetchInterval: POLL });

export function useTopUp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TopUpInput) => api<WalletDto>('/wallet/top-ups', { body: input }),
    onSuccess: (wallet) => qc.setQueryData(['wallet'], wallet),
  });
}

export const useAdminWallets = () =>
  useQuery({
    queryKey: ['admin', 'wallets'],
    queryFn: () => api<DriverWalletRowDto[]>('/admin/wallets'),
    refetchInterval: POLL,
  });

export const useAdminWallet = (driverId: string) =>
  useQuery({
    queryKey: ['admin', 'wallets', driverId],
    queryFn: () => api<AdminWalletDto>(`/admin/wallets/${driverId}`),
  });

export function useAdjustWallet(driverId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AdjustWalletInput) =>
      api<AdminWalletDto>(`/admin/wallets/${driverId}/adjust`, { body: input }),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['admin', 'wallets'] }),
        qc.invalidateQueries({ queryKey: ['admin', 'stats'] }),
      ]);
    },
  });
}

/** Mutation qui rafraîchit les demandes et la fiche concernée une fois que le serveur a répondu. */
export function useRequestAction<TVars = void>(fn: (vars: TVars) => Promise<unknown>, requestId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['requests'] }),
        requestId ? qc.invalidateQueries({ queryKey: ['request', requestId] }) : null,
        qc.invalidateQueries({ queryKey: ['earnings'] }),
      ]);
    },
  });
}

/** Lieux de Découvrir, publiés ou non, dans l'ordre « Populaires ». */
export const useAdminSpots = () =>
  useQuery({ queryKey: ['admin-spots'], queryFn: () => api<AdminSpotDto[]>('/admin/spots') });

/** Un lieu de la liste admin (l'API n'a pas de lecture à l'unité) ; undefined s'il n'existe plus. */
export const useAdminSpot = (id: string) => {
  const q = useAdminSpots();
  return { ...q, data: q.data?.find((s) => s.id === id) };
};

/**
 * Toute écriture sur les lieux rafraîchit la liste admin et le fil Découvrir des clients.
 * Avec `waitForRefresh`, la mutation ne se termine qu'une fois la liste à jour : l'écran qui ouvre
 * ensuite le lieu créé le trouve déjà dans le cache. Sans (suppression), l'écran quitte la fiche
 * tout de suite, sans montrer « ce lieu n'existe plus » le temps du rafraîchissement.
 */
function useSpotMutation<V, R>(fn: (v: V) => Promise<R>, waitForRefresh = true) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => {
      const refreshed = Promise.all([
        qc.invalidateQueries({ queryKey: ['admin-spots'] }),
        qc.invalidateQueries({ queryKey: ['spots'] }),
      ]);
      return waitForRefresh ? refreshed : undefined;
    },
  });
}

export const useCreateSpot = () =>
  useSpotMutation((body: SpotInput) => api<AdminSpotDto>('/admin/spots', { body }));

export const useUpdateSpot = () =>
  useSpotMutation(({ id, body }: { id: string; body: SpotUpdate }) =>
    api<AdminSpotDto>(`/admin/spots/${id}`, { method: 'PATCH', body }),
  );

export const useDeleteSpot = () =>
  useSpotMutation((id: string) => api<void>(`/admin/spots/${id}`, { method: 'DELETE' }), false);

export const useReorderSpots = () =>
  useSpotMutation((ids: string[]) => api<void>('/admin/spots/order', { method: 'PUT', body: { ids } }));

export const useAddSpotPhoto = () =>
  useSpotMutation(({ id, form }: { id: string; form: FormData }) =>
    api<AdminSpotDto>(`/admin/spots/${id}/photos`, { form }),
  );

export const useUpdateSpotPhoto = () =>
  useSpotMutation(({ id, photoId, credit }: { id: string; photoId: string; credit: string }) =>
    api<AdminSpotDto>(`/admin/spots/${id}/photos/${photoId}`, { method: 'PATCH', body: { credit } }),
  );

export const useDeleteSpotPhoto = () =>
  useSpotMutation(({ id, photoId }: { id: string; photoId: string }) =>
    api<void>(`/admin/spots/${id}/photos/${photoId}`, { method: 'DELETE' }),
  );

export const useReorderSpotPhotos = () =>
  useSpotMutation(({ id, ids }: { id: string; ids: string[] }) =>
    api<void>(`/admin/spots/${id}/photos/order`, { method: 'PUT', body: { ids } }),
  );
