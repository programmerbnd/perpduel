import { setChainNow } from '../lib/now';
import type {
  ApiConfig,
  BeltsResponse,
  ClanDetail,
  ClanLadderResponse,
  ClanListResponse,
  EventsResponse,
  H2hResponse,
  HealthResponse,
  LadderResponse,
  LeaderboardResponse,
  LinkRequest,
  LinkResponse,
  MatchDetail,
  MatchListResponse,
  MatchState,
  MeResponse,
  Profile,
  SeasonResponse,
  TradeSetupResponse,
  TradeStatusResponse,
  UserResponse,
  VaultResponse,
} from './types';

export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8790').replace(/\/+$/, '');
export const MOCK_API = import.meta.env.VITE_MOCK_API === '1';

export class ApiRequestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: { method?: 'GET' | 'POST'; body?: unknown }): Promise<T> {
  if (MOCK_API) {
    // Dynamic import keeps the fixtures out of a normal build.
    const { mockRequest } = await import('./mock');
    return mockRequest(path, init) as Promise<T>;
  }
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method: init?.method ?? 'GET',
      headers: init?.body ? { 'content-type': 'application/json' } : undefined,
      body: init?.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiRequestError(0, `Cannot reach the PerpDuel API at ${API_URL}`);
  }
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body && typeof body.error === 'string') message = body.error;
    } catch {
      // keep the generic message
    }
    throw new ApiRequestError(res.status, message);
  }
  const chainNow = Number(res.headers.get('x-chain-now'));
  if (chainNow) setChainNow(chainNow);
  return (await res.json()) as T;
}

export const api = {
  config: () => request<ApiConfig>('/api/config'),
  matches: (state: MatchState) => request<MatchListResponse>(`/api/matches?state=${state}`),
  match: (id: number) => request<MatchDetail>(`/api/matches/${id}`),
  clans: () => request<ClanListResponse>('/api/clans'),
  clan: (id: number) => request<ClanDetail>(`/api/clans/${id}`),
  leaderboard: (window: '1d' | '7d' | '30d') => request<LeaderboardResponse>(`/api/leaderboard?window=${window}`),
  vault: () => request<VaultResponse>('/api/vault'),
  user: (address: string) => request<UserResponse>(`/api/user/${address}`),
  link: (body: LinkRequest) => request<LinkResponse>('/api/link', { method: 'POST', body }),
  health: () => request<HealthResponse>('/health'),
  me: (address: string) => request<MeResponse>(`/api/me?address=${address}`),
  profile: (address: string) => request<Profile>(`/api/profile/${address}`),
  ladder: (scope: 'global' | 'season') => request<LadderResponse>(`/api/ladder?scope=${scope}&limit=50`),
  clanLadder: () => request<ClanLadderResponse>('/api/clans/ladder'),
  h2h: (a: string, b: string) => request<H2hResponse>(`/api/h2h?a=${a}&b=${b}`),
  season: () => request<SeasonResponse>('/api/season'),
  events: () => request<EventsResponse>('/api/events'),
  belts: () => request<BeltsResponse>('/api/belts'),
  tradeStatus: (address: string) => request<TradeStatusResponse>(`/api/trade/status?address=${address}`),
  tradeAgent: (address: string) => request<TradeSetupResponse>('/api/trade/agent', { method: 'POST', body: { address } }),
  tradeConfirm: (address: string) => request<TradeSetupResponse>('/api/trade/confirm', { method: 'POST', body: { address } }),
};
