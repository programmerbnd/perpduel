// Shapes of the PerpDuel HTTP API as the web app reads them.
//
// Conventions
// - camelCase field names
// - addresses are 0x-prefixed strings
// - USDC amounts are decimal strings of base units (6 decimals): "25000000" is 25 USDC
// - pnlBps is a number in basis points: 342 is +3.42%
// - timestamps are unix seconds
// - "not known yet" is null, never 0 or an empty string

// ---------------------------------------------------------------- config

/** GET /api/config */
export interface ApiConfig {
  chainId: number;
  /** The server's own RPC url. May be private: the web app never uses it. */
  rpcUrl?: string;
  /** RPC the browser may use for reads and for adding the chain to a wallet. */
  publicRpcUrl?: string;
  /** Starting equity in USD a player needs for a match to count for rating. */
  minRatedEquityUsd?: number;
  season?: SeasonRef | null;
  eventsEnabled?: boolean;
  /** True only on chain 31337. The dev wallet also needs VITE_DEV_WALLET=1. */
  devWallet?: boolean;
  addresses: {
    usdc: string;
    clans: string;
    scoreSource: string;
    arena: string;
    prizeVault: string;
  };
  /** Arena fee on the pot, in bps. */
  feeBps: number;
  /** Share of each fee that goes to the prize vault, in bps. */
  prizeShareBps: number;
  /** Telegram bot username without the @. Empty string when no bot is configured. */
  botUsername: string;
  tradingEnabled: boolean;
  /** True when USDC is the free-mint test token. */
  mockUsdc?: boolean;
}

// --------------------------------------------------------------- matches

/**
 * open: created, joinable, startTs not reached.
 * live: startTs reached and not settled or voided yet (includes the wait for final scores after endTs).
 * done: settled or voided on chain.
 */
export type MatchState = 'open' | 'live' | 'done';

/** Arena.Mode: ffa is duel, room and tournament; team is a clan war. */
export type MatchMode = 'ffa' | 'team';

/** How the match was created. The contract only knows ffa and team; the server labels the rest. */
export type MatchFormat = 'duel' | 'room' | 'tournament' | 'clanwar';

export interface ClanRef {
  id: number;
  name: string;
}

export interface MatchSummary {
  id: number;
  mode: MatchMode;
  format: MatchFormat;
  state: MatchState;
  creator: string;
  /** Stake per player, USDC base units. */
  stake: string;
  startTs: number;
  endTs: number;
  /** ffa: total seats. team: seats per side. */
  maxPlayers: number;
  playerCount: number;
  /** ffa only: prize share per rank, best first, sums to 10000. Empty for team. */
  payoutBps: number[];
  /** Fee fixed at creation, in bps of the pot. */
  feeBps: number;
  /** stake * playerCount, USDC base units. */
  pot: string;
  /** Sponsor money added on top of the pot (Arena.bonusOf), USDC base units. */
  bonus: string;
  /** team only, side 1. */
  clanA: ClanRef | null;
  /** team only, side 2. */
  clanB: ClanRef | null;
}

export interface MatchPlayer {
  address: string;
  /** Telegram username without the @, when the address is linked. */
  username: string | null;
  /** 1 = side A (every ffa player), 2 = side B. */
  side: 1 | 2;
  /** Starting equity snapshot in USD as a decimal string, e.g. "1520.35". Null before the start. */
  e0: string | null;
  /** Live PnL while the match runs, final PnL once scored. Null before the start. */
  pnlBps: number | null;
  /** Starting equity was under the minimum, so the score is 0. */
  noEquity: boolean;
  /** Final rank, 1 is best. ffa only, null until settled. */
  rank: number | null;
  /** Amount credited at settlement (prize or refund), USDC base units. Null until done. */
  payout: string | null;
}

export interface MatchResult {
  /** settled: paid out. draw: clan war tie, stakes refunded. voided: refunded. */
  outcome: 'settled' | 'draw' | 'voided';
  /** Reason string from the Voided event, when outcome is voided. */
  voidReason: string | null;
  /** team only: 1 or 2, null for a draw or an ffa match. */
  winningSide: 1 | 2 | null;
  /** team only: final average pnlBps of each side. */
  avgA: number | null;
  avgB: number | null;
  /** Total paid to winners, USDC base units. "0" when voided or drawn. */
  prize: string;
  /** Fee taken, USDC base units. "0" when voided or drawn. */
  fee: string;
  settledTs: number;
  txHash: string | null;
}

/** GET /api/matches/:id */
export interface MatchDetail extends MatchSummary {
  players: MatchPlayer[];
  /** Null until state is done. */
  result: MatchResult | null;
  // Game layer (GAME.md section 10). Optional so the page still works against a server without it.
  /** Ticker, oldest first. */
  events?: MatchEvent[];
  /** One per player. */
  tape?: Tape[];
  /** Sampled live pnl per player. */
  series?: PnlSeries[];
  /** Settled matches only. */
  ratingDeltas?: RatingDelta[];
  /** A snapshot was taken late. */
  late?: boolean;
  belt?: { holder: PlayerRef } | null;
  bounty?: { on: PlayerRef; amount: string } | null;
}

/** GET /api/matches?state=open|live|done */
export interface MatchListResponse {
  matches: MatchSummary[];
}

// ----------------------------------------------------------------- clans

export interface ClanSummary {
  id: number;
  name: string;
  leader: string;
  leaderUsername: string | null;
  /** true: anyone can join. false: the leader must invite. */
  open: boolean;
  members: number;
  wins: number;
  losses: number;
  draws: number;
  /** Average 7 day PnL of linked members, in bps. Null when unknown. */
  weeklyPnlBps: number | null;
}

export interface ClanMember {
  address: string;
  username: string | null;
  isLeader: boolean;
  /** 7 day PnL in bps. Null when unknown. */
  weeklyPnlBps: number | null;
}

/** GET /api/clans/:id */
export interface ClanDetail extends ClanSummary {
  memberList: ClanMember[];
  /** Clan wars this clan is or was in, newest first. */
  wars: MatchSummary[];
}

/** GET /api/clans */
export interface ClanListResponse {
  clans: ClanSummary[];
}

// ----------------------------------------------------------- leaderboard

export interface LeaderboardRow {
  address: string;
  username: string | null;
  clan: ClanRef | null;
  /** PnL over the window in bps. Null when unknown. */
  pnlBps: number | null;
  /** Matches won in the window (rank 1, or on the winning side). */
  wins: number;
  /** Matches finished in the window. */
  matches: number;
}

/** GET /api/leaderboard?window=1d|7d|30d */
export interface LeaderboardResponse {
  window: '1d' | '7d' | '30d';
  /** Sorted by pnlBps, best first. */
  byPnl: LeaderboardRow[];
  /** Sorted by wins, most first. */
  byWins: LeaderboardRow[];
}

// ----------------------------------------------------------------- vault

export interface VaultEvent {
  /** funded: PrizeVault.Funded. deposited: PrizeVault.Deposited. fees: PrizeVault.FeesCollected. */
  kind: 'funded' | 'deposited' | 'fees';
  /** USDC base units. */
  amount: string;
  /** funded only. */
  matchId: number | null;
  /** deposited only: the label passed to deposit(), e.g. "bot" or "token". */
  source: string | null;
  /** deposited only. */
  from: string | null;
  ts: number;
  txHash: string | null;
}

/** GET /api/vault */
export interface VaultResponse {
  /** PrizeVault.balance(), USDC base units. */
  balance: string;
  totalDeposited: string;
  totalFromFees: string;
  totalFunded: string;
  /** Newest first. */
  recent: VaultEvent[];
  /** Builder rewards accrued on Hyperliquid, in USD. Not in the vault yet. Null when no builder is set. */
  botRevenueAccruedUsd?: number | null;
  /** Automatic outflow (events and bounties) over the last 7 days, USDC base units. */
  autoOutflow7d?: string;
  /** The most the automation may pay out per rolling 7 days, USDC base units. */
  autoCap7d?: string;
  /** Operator revenue sweeps into the vault, newest first, last 20. */
  sweeps?: VaultSweep[];
}

export interface VaultSweep {
  ts: number;
  /** USDC base units. */
  amount: string;
  /** "bot" or "token". */
  source: string;
  tx: string | null;
}

// ------------------------------------------------------------------ user

export interface UserHistoryRow {
  matchId: number;
  format: MatchFormat;
  /** USDC base units. */
  stake: string;
  endTs: number;
  pnlBps: number | null;
  /** ffa only. */
  rank: number | null;
  /** Amount credited (prize or refund), USDC base units. Null while the match is not done. */
  payout: string | null;
  outcome: 'won' | 'lost' | 'draw' | 'void' | 'pending';
}

/** GET /api/user/:address */
export interface UserResponse {
  address: string;
  username: string | null;
  clan: ClanRef | null;
  /** Arena.claimable(address), USDC base units. */
  claimable: string;
  /** Newest first. */
  history: UserHistoryRow[];
}

// ------------------------------------------------------------------ link

/** POST /api/link. The signature is over the message `PerpDuel link: ${code}`. */
export interface LinkRequest {
  code: string;
  address: string;
  signature: string;
}

export interface LinkResponse {
  ok: boolean;
  /** Telegram username the address is now bound to. */
  username: string | null;
}

// ------------------------------------------------------------ game layer

export interface SeasonRef {
  number: number;
  startTs: number;
  endTs: number;
}

/** GET /health */
export interface HealthResponse {
  ok?: boolean;
  chainId?: number;
  /** Last block the indexer has processed. */
  indexedBlock?: number;
  mockHl?: boolean;
}

/** GET /api/me?address= */
export interface MeResponse {
  linked: boolean;
  username: string | null;
  /** Current Hyperliquid perp account value in USD. Null when unknown. */
  equityUsd: number | null;
  /** Linked and at or over the minimum equity. */
  rated: boolean;
}

/** Tier name as the server sends it, e.g. "Unranked", "Deputy", "Legend". */
export type Tier = string;

export interface PlayerRef {
  address: string;
  username: string | null;
  tier: Tier;
  rating: number | null;
}

export interface LadderRow extends PlayerRef {
  rank: number;
  level: number;
  wins: number;
  losses: number;
  streak: number;
  belt: boolean;
  /** Bounty on this player, USDC base units. Null when there is none. */
  bounty: string | null;
}

/** GET /api/ladder?scope=global|season&limit=50 */
export interface LadderResponse {
  season: SeasonRef | number | null;
  rows: LadderRow[];
}

export interface ClanLadderRow {
  id: number;
  name: string;
  rating: number | null;
  wins: number;
  losses: number;
  draws: number;
  members: number;
}

/** GET /api/clans/ladder */
export interface ClanLadderResponse {
  rows: ClanLadderRow[];
}

/** A finished match as it is referenced from a profile or a head-to-head. */
export interface MatchRef {
  matchId: number;
  format: MatchFormat;
  rank: number | null;
  pnlBps: number | null;
  /** Rating change. Null when the match was exhibition for this player. */
  delta: number | null;
  ts: number;
}

/** GET /api/h2h?a=&b= */
export interface H2hResponse {
  a: PlayerRef;
  b: PlayerRef;
  aWins: number;
  bWins: number;
  /** Cumulative margin in bps, positive when a is ahead. */
  marginBps: number;
  rivalry: boolean;
  last: { matchId: number; ts: number; winner: string | null; aPnlBps: number | null; bPnlBps: number | null; stake: string }[];
}

/** GET /api/season */
export interface SeasonResponse extends SeasonRef {
  top: LadderRow[];
  finaleMatchId: number | null;
}

export interface VaultEventRef {
  kind: string;
  name: string;
  startTs: number;
  matchId: number | null;
  /** Vault bonus if it funds, USDC base units. */
  bonus: string;
}

/** GET /api/events */
export interface EventsResponse {
  upcoming: VaultEventRef[];
}

export interface BeltRow {
  chatTitle: string | null;
  holder: PlayerRef;
  defences: number;
  sinceTs: number;
}

/** GET /api/belts */
export interface BeltsResponse {
  rows: BeltRow[];
}

export interface Tape extends PlayerRef {
  level: number;
  wins: number;
  losses: number;
  streak: number;
  /** Highest notional over account value seen during the match. */
  peakLev: number | null;
  liquidated: boolean;
  /** Duels only: this player's record against the opponent, "3-1". */
  h2h: string | null;
}

export type MatchEventKind = 'start' | 'lead' | 'liq' | 'half' | 'final' | 'comeback' | 'result' | 'join' | 'bounty' | 'belt';

export interface MatchEvent {
  ts: number;
  kind: MatchEventKind;
  text: string;
  address: string | null;
}

export interface PnlSeries {
  address: string;
  /** [unix seconds, pnlBps], oldest first. */
  points: [number, number][];
}

export interface RatingDelta {
  address: string;
  delta: number;
  before: number;
  after: number;
  rated: boolean;
}

export interface Badge {
  id: string;
  name: string;
  desc: string;
}

export interface EarnedBadge extends Badge {
  earnedTs: number;
}

/** GET /api/profile/:address */
export interface Profile extends PlayerRef {
  level: number;
  xp: number;
  /** XP at which the next level starts. */
  xpNext: number;
  peakTier: Tier;
  record: { wins: number; losses: number; draws: number };
  streak: number;
  bestStreak: number;
  ratedMatches: number;
  belt: boolean;
  bounty: string | null;
  badges: EarnedBadge[];
  allBadges: Badge[];
  nemesis: PlayerRef | null;
  rivals: { opp: PlayerRef; wins: number; losses: number }[];
  clan: ClanRef | null;
  /** Newest first. */
  recent: MatchRef[];
  /** Lifetime prize money, USDC base units. */
  totalWon: string;
}

// --------------------------------------------------------------- trading

/** TradeSetup in server/src/trading/service.ts */
export interface TradeSetup {
  agentAddress: string;
  agentName: string;
  agentApproved: boolean;
  builderAddress: string | null;
  builderFeeTenthsBps: number;
  /** As Hyperliquid wants it signed, e.g. "0.05%". */
  maxFeeRate: string;
  builderApproved: boolean;
  hyperliquidChain: 'Mainnet' | 'Testnet';
}

/** GET /api/trade/status?address= */
export interface TradeStatusResponse {
  linked: boolean;
  setup: TradeSetup | null;
}

/** POST /api/trade/agent and POST /api/trade/confirm */
export interface TradeSetupResponse {
  setup: TradeSetup;
}

/** Body of any non-2xx response. */
export interface ApiError {
  error: string;
}
