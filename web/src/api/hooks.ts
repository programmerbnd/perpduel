import { createContext, useContext, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from './client';
import type { ApiConfig, MatchState } from './types';

export const ConfigContext = createContext<ApiConfig | null>(null);

/** The server config. Only call under ConfigGate, which guarantees it is loaded. */
export function useAppConfig(): ApiConfig {
  const c = useContext(ConfigContext);
  if (!c) throw new Error('useAppConfig used outside ConfigGate');
  return c;
}

const status = (e: unknown) => (e as { status?: number } | null)?.status;

/** How long a page keeps asking for a match or clan the indexer has not seen yet. */
export const NOT_FOUND_GRACE_MS = 20_000;

/**
 * Retry policy for pages reached right after a transaction or from a fresh bot link: a 404 is
 * retried every 1.5 s for 20 s from the moment the page opened, then it is a real "not found".
 */
function useGraceRetry(key: unknown) {
  const opened = useMemo(() => Date.now(), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return {
    retry: (count: number, err: unknown) => (status(err) === 404 ? Date.now() - opened < NOT_FOUND_GRACE_MS : count < 2),
    retryDelay: (_count: number, err: unknown) => (status(err) === 404 ? 1_500 : 1_000),
  };
}

/** Game-layer endpoints are newer than the base API. A server without them answers 404: do not hammer it. */
const soft = {
  retry: (count: number, err: unknown) => status(err) !== 404 && count < 1,
};

export function useMatches(state: MatchState) {
  return useQuery({
    queryKey: ['matches', state],
    queryFn: () => api.matches(state),
    refetchInterval: state === 'done' ? 60_000 : 15_000,
  });
}

/** Polls every 5 s until the match is done. A 404 is retried for 20 s before it counts. */
export function useMatch(id: number | null) {
  const grace = useGraceRetry(id);
  return useQuery({
    queryKey: ['match', id],
    queryFn: () => api.match(id as number),
    enabled: id !== null && Number.isInteger(id) && id > 0,
    refetchInterval: (q) => (q.state.data?.state === 'done' || q.state.error ? false : 5_000),
    ...grace,
  });
}

export function useClans() {
  return useQuery({ queryKey: ['clans'], queryFn: api.clans, refetchInterval: 60_000 });
}

export function useClan(id: number | null) {
  const grace = useGraceRetry(id);
  return useQuery({
    queryKey: ['clan', id],
    queryFn: () => api.clan(id as number),
    enabled: id !== null && Number.isInteger(id) && id > 0,
    refetchInterval: (q) => (q.state.error ? false : 30_000),
    ...grace,
  });
}

export function useLeaderboard(window: '1d' | '7d' | '30d') {
  return useQuery({ queryKey: ['leaderboard', window], queryFn: () => api.leaderboard(window), refetchInterval: 60_000 });
}

export function useVault() {
  return useQuery({ queryKey: ['vault'], queryFn: api.vault, refetchInterval: 30_000 });
}

export function useUser(address: string | undefined) {
  return useQuery({
    queryKey: ['user', address?.toLowerCase()],
    queryFn: () => api.user(address as string),
    enabled: !!address,
    refetchInterval: 30_000,
  });
}

// ------------------------------------------------------------ game layer

/** Link and equity state of a wallet. */
export function useMe(address: string | undefined) {
  return useQuery({
    queryKey: ['me', address?.toLowerCase()],
    queryFn: () => api.me(address as string),
    enabled: !!address,
    refetchInterval: 30_000,
    ...soft,
  });
}

export function useProfile(address: string | undefined) {
  return useQuery({
    queryKey: ['profile', address?.toLowerCase()],
    queryFn: () => api.profile(address as string),
    enabled: !!address,
    refetchInterval: 60_000,
    ...soft,
  });
}

export function useLadder(scope: 'global' | 'season', enabled = true) {
  return useQuery({ queryKey: ['ladder', scope], queryFn: () => api.ladder(scope), enabled, refetchInterval: 60_000, ...soft });
}

export function useClanLadder(enabled = true) {
  return useQuery({ queryKey: ['clanLadder'], queryFn: api.clanLadder, enabled, refetchInterval: 60_000, ...soft });
}

export function useBelts(enabled = true) {
  return useQuery({ queryKey: ['belts'], queryFn: api.belts, enabled, refetchInterval: 60_000, ...soft });
}

export function useSeason() {
  return useQuery({ queryKey: ['season'], queryFn: api.season, refetchInterval: 60_000, ...soft });
}

export function useEvents() {
  return useQuery({ queryKey: ['events'], queryFn: api.events, refetchInterval: 60_000, ...soft });
}

export function useH2h(a: string | undefined, b: string | undefined) {
  return useQuery({
    queryKey: ['h2h', a?.toLowerCase(), b?.toLowerCase()],
    queryFn: () => api.h2h(a as string, b as string),
    enabled: !!a && !!b,
    staleTime: 30_000,
    ...soft,
  });
}

export function useTradeStatus(address: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['tradeStatus', address?.toLowerCase()],
    queryFn: () => api.tradeStatus(address as string),
    enabled: !!address && enabled,
    ...soft,
  });
}
