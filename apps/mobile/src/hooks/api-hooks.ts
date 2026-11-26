import type {
  AdminStatsDto,
  AdminUserDto,
  CommissionDto,
  DriverEarningsDto,
  MessageDto,
  OfferDto,
  PricingSettings,
  QuoteDto,
  QuoteInput,
  ReviewDto,
  RideRequestDto,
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

export const useFeed = (near?: string) =>
  useQuery({
    queryKey: ['requests', 'feed', near ?? ''],
    queryFn: () => api<RideRequestDto[]>(`/requests/feed${near ? `?near=${encodeURIComponent(near)}` : ''}`),
    refetchInterval: POLL,
    placeholderData: keepPreviousData,
  });

export const useDriverRides = () =>
  useQuery({
    queryKey: ['requests', 'driver'],
    queryFn: () => api<RideRequestDto[]>('/requests/driver'),
    refetchInterval: POLL,
  });

export const useRequest = (id: string) =>
  useQuery({
    queryKey: ['request', id],
    queryFn: () => api<RideRequestDto>(`/requests/${id}`),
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
