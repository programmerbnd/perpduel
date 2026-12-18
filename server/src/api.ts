import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { getAddress, isAddress } from 'viem';
import type { Boards } from './boards.js';
import { formatOf } from './boards.js';
import type { Bot } from './bot/core.js';
import { OutflowBudget } from './budget.js';
import type { ChainLayer } from './chain.js';
import type { Config, Deployment } from './config.js';
import type { ClanRow, MatchRow, Store } from './db.js';
import { MockHl, type MockUpdate } from './hl/mock.js';
import { WINDOW_SEC, parseWindow, type HlSource } from './hl/types.js';
import type { EventScheduler } from './events.js';
import type { Flywheel } from './flywheel.js';
import type { Game } from './game/service.js';
import { LinkError, completeLink } from './link.js';
import type { Stats } from './stats.js';
import type { TradingService } from './trading/service.js';
import { TtlCache } from './util/queue.js';

export interface ApiDeps {
  cfg: Config;
  dep: Deployment;
  store: Store;
  chain: ChainLayer;
  hl: HlSource;
  boards: Boards;
  stats: Stats;
  bot: Bot;
  game: Game;
  events?: EventScheduler | null;
  flywheel?: Flywheel | null;
  budget?: OutflowBudget;
  trading: TradingService | null;
  botUsername: () => string;
  verifyOnChain?: Parameters<typeof completeLink>[2];
  health?: () => Record<string, unknown>;
  log?: (msg: string) => void;
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const cs = (a: string): string => {
  try {
    return getAddress(a);
  } catch {
    return a;
  }
};

function send(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body, (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(text);
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > 100_000) throw new HttpError(413, 'Body too large');
    chunks.push(chunk as Buffer);
  }
  if (size === 0) return {};
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('not an object');
    return v as Record<string, unknown>;
  } catch {
    throw new HttpError(400, 'Body must be a JSON object');
  }
}

function idParam(s: string): number {
  if (!/^\d{1,12}$/.test(s)) throw new HttpError(400, 'Bad id');
  return Number(s);
}

function addrParam(s: string): string {
  if (!isAddress(s, { strict: false })) throw new HttpError(400, 'Bad address');
  return s.toLowerCase();
}

/** Fixed-window counter per key. Small and in memory: it only has to stop a hammering client. */
export class RateLimiter {
  private hits = new Map<string, { start: number; n: number }>();
  constructor(
    private max: number,
    private windowMs: number,
    private nowMs: () => number = () => Date.now(),
  ) {}

  allow(key: string): boolean {
    const now = this.nowMs();
    const h = this.hits.get(key);
    if (!h || now - h.start >= this.windowMs) {
      if (this.hits.size > 10_000) for (const [k, v] of this.hits) if (now - v.start >= this.windowMs) this.hits.delete(k);
      this.hits.set(key, { start: now, n: 1 });
      return true;
    }
    h.n += 1;
    return h.n <= this.max;
  }
}

/** The HTTP API the web app reads. Shapes follow web/src/api/types.ts. */
export class Api {
  private feeCache = new TtlCache<{ feeBps: number; prizeShareBps: number }>(60_000);
  private vaultCache = new TtlCache<unknown>(5000);
  private boardCache = new TtlCache<unknown>(30_000);
  private clanCache = new TtlCache<number | null>(120_000);
  private balCache = new TtlCache<bigint>(5000);
  private meterCache = new TtlCache<number | null>(60_000);
  private equityCache = new TtlCache<number | null>(5000);
  private budget: OutflowBudget;
  /** POST /api/link and POST /api/trade/*: 20 a minute per client address. */
  readonly limiter = new RateLimiter(20, 60_000);
  readonly server: Server;

  constructor(private d: ApiDeps) {
    this.budget = d.budget ?? new OutflowBudget(d.store);
    this.server = createServer((req, res) => void this.handle(req, res));
  }

  private limit(req: IncomingMessage, bucket: string): void {
    const ip = req.socket.remoteAddress ?? 'unknown';
    if (!this.limiter.allow(`${bucket}:${ip}`)) throw new HttpError(429, 'Too many requests. Give it a minute.');
  }

  /** Vault balance, also handed to the game so bounty prices are quoted against something current. */
  private async vaultBalance(): Promise<bigint> {
    const bal = await this.balCache.get('bal', async () => (await this.d.chain.vaultStats()).balance);
    this.d.game.vaultBalance = bal;
    return bal;
  }

  listen(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(this.d.cfg.port, '127.0.0.1', () => resolve());
    });
  }

  close(): Promise<void> {
    return new Promise((resolve) => this.server.close(() => resolve()));
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    res.setHeader('access-control-allow-origin', '*');
    res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS');
    res.setHeader('access-control-allow-headers', 'content-type');
    res.setHeader('access-control-max-age', '600');
    res.setHeader('access-control-expose-headers', 'x-chain-now');
    // The web app runs its countdowns on chain time, not the visitor's clock.
    try {
      res.setHeader('x-chain-now', String(await this.d.chain.now()));
    } catch {
      // chain unreachable: the client falls back to its own clock
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const parts = url.pathname.replace(/\/+$/, '').split('/').filter(Boolean).map(decodeURIComponent);
      const out = await this.route(req.method ?? 'GET', parts, url.searchParams, req);
      if (out === undefined) send(res, 404, { error: 'Not found' });
      else send(res, 200, out);
    } catch (e) {
      if (e instanceof HttpError || e instanceof LinkError) send(res, e.status, { error: e.message });
      else {
        this.d.log?.(`api: ${req.method} ${req.url}: ${(e as Error).message}`);
        send(res, 500, { error: 'Server error' });
      }
    }
  }

  private async route(method: string, p: string[], q: URLSearchParams, req: IncomingMessage): Promise<unknown> {
    const [a, b, c] = p;
    if (method === 'GET') {
      if (a === 'health' && p.length === 1) return { ok: true, ...(this.d.health?.() ?? {}) };
      if (a === 'api') {
        if (b === 'config' && p.length === 2) return this.config();
        if (b === 'matches' && p.length === 2) return this.matches(q.get('state'));
        if (b === 'matches' && p.length === 3) return this.match(idParam(c));
        if (b === 'clans' && p.length === 2) return this.clans();
        if (b === 'clans' && c === 'ladder' && p.length === 3) return { rows: this.d.game.clanLadder() };
        if (b === 'clans' && p.length === 3) return this.clan(idParam(c));
        if (b === 'me' && p.length === 2) return this.me(addrParam(q.get('address') ?? ''));
        if (b === 'profile' && p.length === 3) return this.profile(addrParam(c));
        if (b === 'ladder' && p.length === 2) return this.ladder(q.get('scope'), q.get('limit'));
        if (b === 'h2h' && p.length === 2) return this.h2h(addrParam(q.get('a') ?? ''), addrParam(q.get('b') ?? ''));
        if (b === 'season' && p.length === 2) return this.season();
        if (b === 'events' && p.length === 2) return this.events();
        if (b === 'belts' && p.length === 2) return this.belts();
        if (b === 'leaderboard' && p.length === 2) return this.leaderboard(q.get('window'));
        if (b === 'vault' && p.length === 2) return this.vault();
        if (b === 'user' && p.length === 3) return this.user(addrParam(c));
        if (b === 'trade' && c === 'status' && p.length === 3) return this.tradeStatus(addrParam(q.get('address') ?? ''));
      }
      if (a === 'dev' && b === 'outbox' && p.length === 2 && this.d.cfg.devBot) {
        const chat = q.get('chatId');
        return { messages: this.d.store.recentOutbox(chat === null ? null : Number(chat), 100).reverse() };
      }
      return undefined;
    }
    if (method === 'POST') {
      if (a === 'api' && b === 'link' && p.length === 2) {
        this.limit(req, 'link');
        const r = await completeLink(this.d.store, await readJson(req), this.d.verifyOnChain);
        // Tell them in the DM where the link started. The outbox delivers it.
        this.d.store.enqueue(r.tgId, `Wallet linked: ${r.address.slice(0, 6)}..${r.address.slice(-4)}. You are cleared to duel. Call someone out with /duel in a group.`);
        return { ok: true, username: r.username };
      }
      if (a === 'api' && b === 'trade' && p.length === 3 && (c === 'agent' || c === 'confirm')) {
        this.limit(req, 'trade');
        return this.tradeSetup(c, await readJson(req));
      }
      if (a === 'dev' && this.d.cfg.devBot) {
        if (b === 'bot' && p.length === 2) return this.devBot(await readJson(req));
        if (b === 'link' && p.length === 2) return this.devLink(await readJson(req));
      }
      if (a === 'dev' && b === 'hl' && p.length === 3 && this.d.cfg.mockHl && this.d.hl instanceof MockHl) {
        const state = this.d.hl.set(addrParam(c), await this.mockBody(req));
        this.d.boards.invalidate();
        this.d.stats.clear();
        return { address: addrParam(c), ...state };
      }
      return undefined;
    }
    throw new HttpError(405, 'Method not allowed');
  }

  // ---------------------------------------------------------------- dev

  private async mockBody(req: IncomingMessage): Promise<MockUpdate> {
    const body = await readJson(req);
    try {
      // Validate by applying to a scratch mock first, so a bad body changes nothing.
      new MockHl().set('0x0000000000000000000000000000000000000001', body as MockUpdate);
    } catch (e) {
      throw new HttpError(400, (e as Error).message);
    }
    return body as MockUpdate;
  }

  private async devBot(body: Record<string, unknown>): Promise<unknown> {
    const from = body.from as { id?: unknown; username?: unknown } | undefined;
    const chatId = Number(body.chatId);
    const fromId = Number(from?.id);
    if (!Number.isFinite(chatId) || !Number.isFinite(fromId) || typeof body.text !== 'string') {
      throw new HttpError(400, 'Need { chatId, chatType, from: { id, username }, text }');
    }
    const replies = await this.d.bot.handle({
      chatId,
      chatType: body.chatType === 'private' ? 'private' : 'group',
      from: { id: fromId, username: typeof from?.username === 'string' ? from.username : null },
      text: body.text,
      mentions: Array.isArray(body.mentions) ? (body.mentions as { id?: number; username?: string }[]) : undefined,
      isAdmin: body.isAdmin === true,
      chatTitle: typeof body.chatTitle === 'string' ? body.chatTitle : undefined,
    });
    return { replies };
  }

  /** Dev-only link bypass: binds a Telegram id to an address without a signature. */
  private devLink(body: Record<string, unknown>): unknown {
    const tgId = Number(body.tgId);
    if (!Number.isFinite(tgId) || typeof body.address !== 'string') throw new HttpError(400, 'Need { tgId, username?, address }');
    const address = addrParam(body.address);
    this.d.store.linkUser(tgId, address, typeof body.username === 'string' ? body.username : null);
    return { ok: true, tgId, address: cs(address), username: this.d.store.user(tgId)?.username ?? null };
  }

  // ------------------------------------------------------------- config

  private fees() {
    return this.feeCache.get('fees', () => this.d.chain.fees());
  }

  private async config(): Promise<unknown> {
    const { feeBps, prizeShareBps } = await this.fees();
    const { dep, cfg } = this.d;
    return {
      chainId: cfg.chainId,
      // Kept for older clients. It is the public url too: the server's own RPC url never leaves the server.
      rpcUrl: cfg.publicRpcUrl,
      publicRpcUrl: cfg.publicRpcUrl,
      minRatedEquityUsd: cfg.minRatedEquityUsd,
      season: this.d.game.season(await this.d.chain.now()),
      eventsEnabled: cfg.eventsEnabled,
      devWallet: cfg.chainId === 31337,
      addresses: { usdc: dep.usdc, clans: dep.clans, scoreSource: dep.scoreSource, arena: dep.arena, prizeVault: dep.prizeVault },
      feeBps,
      prizeShareBps,
      botUsername: this.d.botUsername(),
      tradingEnabled: cfg.tradingEnabled,
      mockUsdc: dep.mockUsdc === true,
    };
  }

  // ------------------------------------------------------------ matches

  private clanRef(id: number): { id: number; name: string } | null {
    if (!id) return null;
    return { id, name: this.d.store.clan(id)?.name ?? `clan ${id}` };
  }

  private summary(m: MatchRow, now: number, globalFeeBps: number) {
    const playerCount = this.d.store.playerCount(m.id);
    const team = m.mode === 1;
    return {
      id: m.id,
      mode: team ? 'team' : 'ffa',
      format: formatOf(m),
      state: m.state !== 'open' ? 'done' : now < m.start_ts ? 'open' : 'live',
      creator: cs(m.creator),
      stake: m.stake,
      startTs: m.start_ts,
      endTs: m.end_ts,
      maxPlayers: m.max_players,
      playerCount,
      payoutBps: team ? [] : (JSON.parse(m.payout_bps) as number[]),
      feeBps: m.fee_bps >= 0 ? m.fee_bps : globalFeeBps,
      pot: (BigInt(m.stake) * BigInt(playerCount)).toString(),
      bonus: m.bonus,
      clanA: team ? this.clanRef(m.clan_a) : null,
      clanB: team ? this.clanRef(m.clan_b) : null,
    };
  }

  private async matches(state: string | null): Promise<unknown> {
    if (state !== null && state !== 'open' && state !== 'live' && state !== 'done') {
      throw new HttpError(400, 'state must be open, live or done');
    }
    const [now, fees] = await Promise.all([this.d.chain.now(), this.fees()]);
    const rows = state === 'done' ? this.d.store.matchesByState(['settled', 'voided']).slice(0, 100) : state === null ? this.d.store.matchesByState(['open', 'settled', 'voided']).slice(0, 200) : this.d.store.matchesByState(['open']);
    const all = rows.map((m) => this.summary(m, now, fees.feeBps));
    return { matches: state === null ? all : all.filter((m) => m.state === state) };
  }

  private async match(id: number): Promise<unknown> {
    const [board, fees] = await Promise.all([this.d.boards.get(id), this.fees()]);
    if (!board) throw new HttpError(404, 'No such match');
    const m = board.match;
    const done = m.state !== 'open';
    await this.vaultBalance().catch(() => 0n);
    const g = this.d.game;
    const belt = g.beltOf(m.chat_id);
    const bountyAmount = BigInt(m.bounty_amount ?? '0');
    return {
      ...this.summary(m, board.now, fees.feeBps),
      events: this.d.store.matchEvents(id).map((e) => ({ ts: e.ts, kind: e.kind, text: e.text, address: e.address ? cs(e.address) : null })),
      tape: g.tape(m),
      series: g.series(id),
      ratingDeltas: m.state === 'settled' ? g.ratingDeltas(id) : [],
      late: m.late_end === 1 || board.rows.some((r) => r.lateSnapshot),
      belt: belt ? { holder: g.ref(belt.holder) } : null,
      bounty: m.bounty_on && bountyAmount > 0n ? { on: g.ref(m.bounty_on), amount: bountyAmount.toString() } : null,
      players: board.rows.map((r) => ({
        address: cs(r.address),
        username: r.username,
        side: r.side === 2 ? 2 : 1,
        e0: r.e0 === null ? null : r.e0.toFixed(2),
        pnlBps: r.pnlBps,
        noEquity: r.noEquity,
        rank: m.mode === 0 ? r.rank : null,
        payout: r.payout === null ? null : r.payout.toString(),
      })),
      result: done
        ? {
            outcome: m.draw === 1 ? 'draw' : m.state === 'voided' ? 'voided' : 'settled',
            voidReason: m.state === 'voided' || m.draw === 1 ? m.void_reason : null,
            winningSide: m.winning_side === 1 || m.winning_side === 2 ? m.winning_side : null,
            avgA: m.mode === 1 ? m.avg_a : null,
            avgB: m.mode === 1 ? m.avg_b : null,
            prize: m.prize ?? '0',
            fee: m.fee ?? '0',
            settledTs: m.settled_ts ?? m.end_ts,
            txHash: m.settle_tx || null,
          }
        : null,
    };
  }

  // -------------------------------------------------------------- clans

  private clanWeekly(id: number): Promise<number | null> {
    return this.clanCache.get(String(id), () => this.d.stats.averageWeekly(this.d.store.clanMembers(id)));
  }

  private async clanSummary(c: ClanRow) {
    return {
      id: c.id,
      name: c.name,
      leader: cs(c.leader),
      leaderUsername: this.d.store.userByAddress(c.leader)?.username ?? null,
      open: c.open === 1,
      members: c.members,
      wins: c.wins,
      losses: c.losses,
      draws: c.draws,
      weeklyPnlBps: await this.clanWeekly(c.id),
    };
  }

  private async clans(): Promise<unknown> {
    return { clans: await Promise.all(this.d.store.clans().map((c) => this.clanSummary(c))) };
  }

  private async clan(id: number): Promise<unknown> {
    const c = this.d.store.clan(id);
    if (!c) throw new HttpError(404, 'No such clan');
    const members = this.d.store.clanMembers(id);
    const [weekly, now, fees, summary] = await Promise.all([
      this.d.stats.many(members, '7d'),
      this.d.chain.now(),
      this.fees(),
      this.clanSummary(c),
    ]);
    return {
      ...summary,
      memberList: members.map((a) => ({
        address: cs(a),
        username: this.d.store.userByAddress(a)?.username ?? null,
        isLeader: a === c.leader,
        weeklyPnlBps: weekly.get(a) ?? null,
      })),
      wars: this.d.store.matchesForClan(id).map((m) => this.summary(m, now, fees.feeBps)),
    };
  }

  // -------------------------------------------------------- leaderboard

  private leaderboard(raw: string | null): Promise<unknown> {
    const window = parseWindow(raw, '7d');
    if (!window) throw new HttpError(400, 'window must be 1d, 7d or 30d');
    return this.boardCache.get(window, async () => {
      const now = await this.d.chain.now();
      const since = now - WINDOW_SEC[window];
      const record = new Map<string, { wins: number; matches: number }>();
      for (const m of this.d.store.matchesByState(['settled'])) {
        if ((m.settled_ts ?? 0) < since || m.draw === 1) continue;
        for (const p of this.d.store.players(m.id)) {
          const r = record.get(p.address) ?? { wins: 0, matches: 0 };
          r.matches += 1;
          if (m.mode === 0 ? p.rank === 1 : p.side === m.winning_side) r.wins += 1;
          record.set(p.address, r);
        }
      }
      const addresses = [...new Set([...this.d.store.linkedUsers().map((u) => u.address!), ...record.keys()])].slice(0, 200);
      const pnl = await this.d.stats.many(addresses, window);
      const rows = addresses.map((a) => {
        const clan = this.d.store.clanOfAddress(a);
        return {
          address: cs(a),
          username: this.d.store.userByAddress(a)?.username ?? null,
          clan: clan ? { id: clan.id, name: clan.name } : null,
          pnlBps: pnl.get(a) ?? null,
          wins: record.get(a)?.wins ?? 0,
          matches: record.get(a)?.matches ?? 0,
        };
      });
      return {
        window,
        byPnl: rows
          .filter((r) => r.pnlBps !== null)
          .sort((x, y) => (y.pnlBps as number) - (x.pnlBps as number))
          .slice(0, 50),
        byWins: rows
          .filter((r) => r.matches > 0)
          .sort((x, y) => y.wins - x.wins || x.matches - y.matches || (y.pnlBps ?? -Infinity) - (x.pnlBps ?? -Infinity))
          .slice(0, 50),
      };
    });
  }

  // -------------------------------------------------------------- vault

  private vault(): Promise<unknown> {
    return this.vaultCache.get('vault', async () => {
      const v = await this.d.chain.vaultStats();
      this.d.game.vaultBalance = v.balance;
      const now = await this.d.chain.now();
      const fw = this.d.flywheel;
      return {
        botRevenueAccruedUsd: fw ? await this.meterCache.get('meter', () => fw.builderMeter()) : null,
        autoOutflow7d: this.budget.used7d(now).toString(),
        autoCap7d: this.budget.cap(v.balance).toString(),
        sweeps: this.d.store.sweeps(20).map((s) => ({ ts: s.ts, amount: s.amount, source: s.source, tx: s.tx })),
        balance: v.balance.toString(),
        totalDeposited: v.totalDeposited.toString(),
        totalFromFees: v.totalFromFees.toString(),
        totalFunded: v.totalFunded.toString(),
        recent: this.d.store.vaultEvents(25).map((e) => ({
          kind: e.kind,
          amount: e.amount,
          matchId: e.match_id,
          source: e.source,
          from: e.sender ? cs(e.sender) : null,
          ts: e.ts,
          txHash: e.tx_hash || null,
        })),
      };
    });
  }

  // --------------------------------------------------------------- game

  private async me(address: string): Promise<unknown> {
    const user = this.d.store.userByAddress(address);
    const equityUsd = await this.equityCache.get(address, async () => {
      try {
        const v = await this.d.hl.accountValue(address);
        return Number.isFinite(v) ? v : null;
      } catch {
        return null;
      }
    });
    return {
      linked: Boolean(user),
      username: user?.username ?? null,
      equityUsd,
      rated: Boolean(user) && equityUsd !== null && equityUsd >= this.d.cfg.minRatedEquityUsd,
    };
  }

  private async profile(address: string): Promise<unknown> {
    await this.vaultBalance().catch(() => 0n);
    return this.d.game.profile(address);
  }

  private async ladder(scopeRaw: string | null, limitRaw: string | null): Promise<unknown> {
    const scope = scopeRaw ?? 'global';
    if (scope !== 'global' && scope !== 'season') throw new HttpError(400, 'scope must be global or season');
    let limit = 50;
    if (limitRaw !== null) {
      if (!/^\d{1,4}$/.test(limitRaw) || Number(limitRaw) < 1) throw new HttpError(400, 'limit must be a number from 1 to 200');
      limit = Math.min(200, Number(limitRaw));
    }
    await this.vaultBalance().catch(() => 0n);
    return { season: this.d.game.season(await this.d.chain.now()), rows: this.d.game.ladder(scope, limit) };
  }

  private async h2h(a: string, b: string): Promise<unknown> {
    if (a === b) throw new HttpError(400, 'a and b must be different addresses');
    return this.d.game.h2h(a, b);
  }

  private async season(): Promise<unknown> {
    await this.vaultBalance().catch(() => 0n);
    const s = this.d.game.season(await this.d.chain.now());
    return { ...s, top: this.d.game.ladder('season', 10), finaleMatchId: this.d.events?.finaleMatchId(s.number) ?? null };
  }

  private async events(): Promise<unknown> {
    const ev = this.d.events;
    if (!ev) return { upcoming: [] };
    const [now, vault] = await Promise.all([this.d.chain.now(), this.vaultBalance()]);
    return { upcoming: ev.upcoming(now, vault) };
  }

  private belts(): unknown {
    return { rows: this.d.game.belts() };
  }

  // --------------------------------------------------------------- user

  private async user(address: string): Promise<unknown> {
    const claimable = await this.d.chain.claimable(address);
    const clan = this.d.store.clanOfAddress(address);
    const history = this.d.store.matchesForAddress(address).map((m) => {
      const p = this.d.store.player(m.id, address)!;
      const done = m.state !== 'open';
      const payout = done ? (this.d.store.credits(m.id).get(address) ?? 0n) : null;
      let outcome: 'won' | 'lost' | 'draw' | 'void' | 'pending' = 'pending';
      if (m.draw === 1) outcome = 'draw';
      else if (m.state === 'voided') outcome = 'void';
      else if (m.state === 'settled') {
        const won = m.mode === 1 ? p.side === m.winning_side : (payout ?? 0n) > 0n;
        outcome = won ? 'won' : 'lost';
      }
      return {
        matchId: m.id,
        format: formatOf(m),
        stake: m.stake,
        endTs: m.end_ts,
        pnlBps: done || m.posted === 1 ? p.pnl_bps : null,
        rank: m.mode === 0 ? p.rank : null,
        payout: payout === null ? null : payout.toString(),
        outcome,
      };
    });
    return {
      address: cs(address),
      username: this.d.store.userByAddress(address)?.username ?? null,
      clan: clan ? { id: clan.id, name: clan.name } : null,
      claimable: claimable.toString(),
      history,
    };
  }

  // ------------------------------------------------------------ trading

  private requireTrading(): TradingService {
    if (!this.d.cfg.tradingEnabled || !this.d.trading) throw new HttpError(404, 'Trading is switched off');
    return this.d.trading;
  }

  private tradeStatus(address: string): unknown {
    const t = this.requireTrading();
    return { linked: Boolean(this.d.store.userByAddress(address)), setup: t.status(address) };
  }

  private async tradeSetup(step: 'agent' | 'confirm', body: Record<string, unknown>): Promise<unknown> {
    const t = this.requireTrading();
    const address = addrParam(typeof body.address === 'string' ? body.address : '');
    if (!this.d.store.userByAddress(address)) throw new HttpError(403, 'Link this wallet to your Telegram account first');
    if (step === 'agent') return { setup: t.getOrCreateAgent(address) };
    const setup = await t.confirm(address);
    if (!setup) throw new HttpError(404, 'No agent for this wallet yet');
    return { setup };
  }
}
