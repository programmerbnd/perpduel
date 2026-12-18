// Every HTTP route must return exactly the shapes in web/src/api/types.ts.
// Responses are built from fixture rows (logs applied to an in-memory store) and served over loopback.
import type { AddressInfo } from 'node:net';
import { privateKeyToAccount } from 'viem/accounts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Api } from '../src/api.js';
import { loadConfig, type Deployment } from '../src/config.js';
import { Indexer } from '../src/indexer.js';
import { createLinkCode, linkMessage } from '../src/link.js';
import { ALICE, BOB, CAROL, log, makeWorld, matchCreated } from './helpers.js';

const DEP: Deployment = {
  chainId: 31337,
  usdc: '0x5FbDB2315678afecb367f032d93F642f64180aa3',
  clans: '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512',
  scoreSource: '0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0',
  arena: '0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9',
  prizeVault: '0x0165878A594ca255338adfa4d48449f69242Eb8F',
  deployBlock: 1,
};

// Key lists copied from web/src/api/types.ts.
const CONFIG = ['chainId', 'rpcUrl', 'publicRpcUrl', 'minRatedEquityUsd', 'season', 'eventsEnabled', 'devWallet', 'addresses', 'feeBps', 'prizeShareBps', 'botUsername', 'tradingEnabled', 'mockUsdc'];
const ADDRESSES = ['usdc', 'clans', 'scoreSource', 'arena', 'prizeVault'];
const SUMMARY = ['id', 'mode', 'format', 'state', 'creator', 'stake', 'startTs', 'endTs', 'maxPlayers', 'playerCount', 'payoutBps', 'feeBps', 'pot', 'bonus', 'clanA', 'clanB'];
const PLAYER = ['address', 'username', 'side', 'e0', 'pnlBps', 'noEquity', 'rank', 'payout'];
const RESULT = ['outcome', 'voidReason', 'winningSide', 'avgA', 'avgB', 'prize', 'fee', 'settledTs', 'txHash'];
const CLAN = ['id', 'name', 'leader', 'leaderUsername', 'open', 'members', 'wins', 'losses', 'draws', 'weeklyPnlBps'];
const MEMBER = ['address', 'username', 'isLeader', 'weeklyPnlBps'];
const LB_ROW = ['address', 'username', 'clan', 'pnlBps', 'wins', 'matches'];
const VAULT = ['balance', 'totalDeposited', 'totalFromFees', 'totalFunded', 'recent', 'botRevenueAccruedUsd', 'autoOutflow7d', 'autoCap7d', 'sweeps'];
// GAME.md section 10.
const DETAIL_EXTRA = ['events', 'tape', 'series', 'ratingDeltas', 'late', 'belt', 'bounty'];
const PLAYER_REF = ['address', 'username', 'tier', 'rating'];
const LADDER_ROW = [...PLAYER_REF, 'rank', 'level', 'wins', 'losses', 'streak', 'belt', 'bounty'];
const TAPE = [...PLAYER_REF, 'level', 'wins', 'losses', 'streak', 'peakLev', 'liquidated', 'h2h'];
const MATCH_EVENT = ['ts', 'kind', 'text', 'address'];
const EVENT_KINDS = ['start', 'lead', 'liq', 'half', 'final', 'comeback', 'result', 'join', 'bounty', 'belt'];
const PROFILE = [...PLAYER_REF, 'level', 'xp', 'xpNext', 'peakTier', 'record', 'streak', 'bestStreak', 'ratedMatches', 'belt', 'bounty', 'badges', 'allBadges', 'nemesis', 'rivals', 'clan', 'recent', 'totalWon'];
const SEASON = ['number', 'startTs', 'endTs'];
const VAULT_EVENT = ['kind', 'amount', 'matchId', 'source', 'from', 'ts', 'txHash'];
const USER = ['address', 'username', 'clan', 'claimable', 'history'];
const HISTORY = ['matchId', 'format', 'stake', 'endTs', 'pnlBps', 'rank', 'payout', 'outcome'];

const keys = (o: unknown) => Object.keys(o as object).sort();
const same = (o: unknown, expected: string[]) => expect(keys(o)).toEqual([...expected].sort());
const UNITS = /^\d+$/;
const ADDR = /^0x[0-9a-fA-F]{40}$/;

const w = makeWorld();
let api: Api;
let base = '';
const get = async (path: string) => {
  const res = await fetch(base + path);
  return { status: res.status, body: (await res.json()) as any, headers: res.headers };
};
const post = async (path: string, body: unknown) => {
  const res = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, body: (await res.json()) as any };
};

beforeAll(async () => {
  w.store.linkUser(101, ALICE, 'alice');
  w.store.linkUser(102, BOB, 'bob');
  w.chain.time = 1_000_400;
  w.chain.claimables.set(ALICE, 48_750_000n);
  for (const [a, v] of [[ALICE, 1100], [BOB, 900]] as const) {
    w.hl.set(a, { accountValue: 1000 });
    w.hl.set(a, { accountValue: v });
  }
  const ix = new Indexer(w.store, { blockNumber: async () => 0, logs: async () => [], blockTs: async () => 0 }, { deployBlock: 0, range: 10, now: async () => 0 });
  const apply = (...logs: ReturnType<typeof log>[]) => logs.forEach((l) => ix.apply(l, 1_000_950, 0));
  apply(
    log('clans', 'ClanCreated', { clanId: 1n, name: 'bulls', leader: ALICE, open: true }),
    log('clans', 'Joined', { clanId: 1n, member: ALICE }),
    log('clans', 'ClanCreated', { clanId: 2n, name: 'bears', leader: BOB, open: false }),
    log('clans', 'Joined', { clanId: 2n, member: BOB }),
    // 1: settled duel, created by the bot
    matchCreated(1, { startTs: 1_000_000n, endTs: 1_000_300n }),
    log('arena', 'Joined', { matchId: 1n, player: ALICE, side: 1 }),
    log('arena', 'Joined', { matchId: 1n, player: BOB, side: 1 }),
    log('arena', 'Credited', { matchId: 1n, player: ALICE, amount: 48_750_000n }),
    log('arena', 'Credited', { matchId: 1n, player: CAROL, amount: 1_250_000n }),
    log('arena', 'Settled', { matchId: 1n, ranked: [ALICE, BOB], pnlBps: [1000n, -1364n], prize: 48_750_000n, fee: 1_250_000n }),
    // 2: live room created outside the bot, one player snapshotted
    matchCreated(2, { maxPlayers: 8, startTs: 1_000_350n, endTs: 1_009_000n }),
    log('arena', 'Joined', { matchId: 2n, player: ALICE, side: 1 }),
    log('arena', 'Joined', { matchId: 2n, player: BOB, side: 1 }),
    log('arena', 'Sponsored', { matchId: 2n, sponsor: CAROL, amount: 5_000_000n }),
    // 3: open tournament, nobody in yet
    matchCreated(3, { maxPlayers: 16, payoutBps: [6000, 3000, 1000], startTs: 1_005_000n, endTs: 1_090_000n }),
    // 4: voided room
    matchCreated(4, { maxPlayers: 4, startTs: 1_000_000n, endTs: 1_000_100n }),
    log('arena', 'Joined', { matchId: 4n, player: BOB, side: 1 }),
    log('arena', 'Credited', { matchId: 4n, player: BOB, amount: 25_000_000n }),
    log('arena', 'Voided', { matchId: 4n, reason: 'not enough players' }),
    // 5: drawn clan war, 6: won clan war
    matchCreated(5, { mode: 1, clanA: 1n, clanB: 2n, maxPlayers: 3, payoutBps: [], startTs: 1_000_000n, endTs: 1_000_100n }),
    log('arena', 'Joined', { matchId: 5n, player: ALICE, side: 1 }),
    log('arena', 'Joined', { matchId: 5n, player: BOB, side: 2 }),
    log('arena', 'Voided', { matchId: 5n, reason: 'draw' }),
    log('arena', 'TeamSettled', { matchId: 5n, winningSide: 0, avgA: 50n, avgB: 50n, prize: 0n, fee: 0n }),
    matchCreated(6, { mode: 1, clanA: 1n, clanB: 2n, maxPlayers: 3, payoutBps: [], startTs: 1_000_000n, endTs: 1_000_100n }),
    log('arena', 'Joined', { matchId: 6n, player: ALICE, side: 1 }),
    log('arena', 'Joined', { matchId: 6n, player: BOB, side: 2 }),
    log('arena', 'TeamSettled', { matchId: 6n, winningSide: 2, avgA: -120n, avgB: 340n, prize: 48_750_000n, fee: 1_250_000n }),
    log('vault', 'Deposited', { from: CAROL, amount: 9_000_000n, source: 'bot' }),
    log('vault', 'FeesCollected', { amount: 750_000n }),
    log('vault', 'Funded', { matchId: 3n, amount: 2_000_000n }),
  );
  w.store.setMatchOrigin(1, -500, 'duel', 101);
  w.store.setMatch(1, { fee_bps: 250 });
  w.store.setPlayer(1, ALICE, { e0: 1520.349, e0_ms: 1 });
  w.store.setPlayer(2, ALICE, { e0: 1000, e0_ms: 1 });

  const cfg = loadConfig({ PORT: '0', DEV_BOT: '1', MOCK_HL: '1', RPC_URL: 'http://127.0.0.1:8545' });
  api = new Api({ cfg, dep: DEP, store: w.store, chain: w.chain, hl: w.hl, boards: w.boards, stats: w.stats, bot: w.bot, game: w.game, trading: null, botUsername: () => '' });
  await api.listen();
  base = `http://127.0.0.1:${(api.server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await api.close();
});

describe('GET /api/config', () => {
  it('matches ApiConfig', async () => {
    const { body, headers } = await get('/api/config');
    same(body, CONFIG);
    same(body.addresses, ADDRESSES);
    expect(body).toMatchObject({ chainId: 31337, rpcUrl: 'http://127.0.0.1:8545', feeBps: 250, prizeShareBps: 6000, botUsername: '', tradingEnabled: false });
    expect(body.addresses.arena).toBe(DEP.arena);
    expect(headers.get('access-control-allow-origin')).toBe('*');
  });
});

describe('GET /api/matches', () => {
  it('wraps the list and filters by state', async () => {
    const ids = async (s: string) => (await get(`/api/matches?state=${s}`)).body.matches.map((m: any) => m.id);
    expect(await ids('open')).toEqual([3]);
    expect(await ids('live')).toEqual([2]);
    expect(await ids('done')).toEqual([6, 5, 4, 1]);
    const bad = await get('/api/matches?state=weird');
    expect(bad.status).toBe(400);
    same(bad.body, ['error']);
  });

  it('every row is a MatchSummary with the documented value types', async () => {
    const all = [...(await get('/api/matches?state=open')).body.matches, ...(await get('/api/matches?state=live')).body.matches, ...(await get('/api/matches?state=done')).body.matches];
    expect(all.length).toBe(6);
    for (const m of all) {
      same(m, SUMMARY);
      expect(['ffa', 'team']).toContain(m.mode);
      expect(['duel', 'room', 'tournament', 'clanwar']).toContain(m.format);
      expect(m.creator).toMatch(ADDR);
      for (const k of ['stake', 'pot', 'bonus']) expect(m[k]).toMatch(UNITS);
      for (const k of ['id', 'startTs', 'endTs', 'maxPlayers', 'playerCount', 'feeBps']) expect(typeof m[k]).toBe('number');
      expect(Array.isArray(m.payoutBps)).toBe(true);
    }
    const by = Object.fromEntries(all.map((m) => [m.id, m]));
    // Format: stored for bot matches, inferred from seats and payout otherwise.
    expect([1, 2, 3, 4, 5].map((i) => by[i].format)).toEqual(['duel', 'room', 'tournament', 'room', 'clanwar']);
    expect(by[2]).toMatchObject({ mode: 'ffa', state: 'live', stake: '25000000', playerCount: 2, pot: '50000000', bonus: '5000000', payoutBps: [10000], clanA: null, clanB: null });
    expect(by[3].payoutBps).toEqual([6000, 3000, 1000]);
    expect(by[6]).toMatchObject({ mode: 'team', payoutBps: [], clanA: { id: 1, name: 'bulls' }, clanB: { id: 2, name: 'bears' } });
    expect(by[2].feeBps).toBe(250); // falls back to the Arena fee until the per-match fee is read
  });
});

describe('GET /api/matches/:id', () => {
  it('settled ffa: MatchDetail with ranks, payouts and a result', async () => {
    const { body } = await get('/api/matches/1');
    same(body, [...SUMMARY, ...DETAIL_EXTRA, 'players', 'result']);
    body.players.forEach((p: unknown) => same(p, PLAYER));
    same(body.result, RESULT);
    expect(body.players).toEqual([
      { address: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8', username: 'alice', side: 1, e0: '1520.35', pnlBps: 1000, noEquity: false, rank: 1, payout: '48750000' },
      { address: '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC', username: 'bob', side: 1, e0: null, pnlBps: -1364, noEquity: false, rank: 2, payout: '0' },
    ]);
    expect(body.result).toEqual({ outcome: 'settled', voidReason: null, winningSide: null, avgA: null, avgB: null, prize: '48750000', fee: '1250000', settledTs: 1_000_950, txHash: '0xtx10' });
    expect(body.state).toBe('done');
  });

  it('live: pnl for snapshotted players, null result', async () => {
    const { body } = await get('/api/matches/2');
    expect(body.result).toBeNull();
    expect(body.players).toEqual([
      { address: expect.stringMatching(ADDR), username: 'alice', side: 1, e0: '1000.00', pnlBps: 1000, noEquity: false, rank: null, payout: null },
      { address: expect.stringMatching(ADDR), username: 'bob', side: 1, e0: null, pnlBps: null, noEquity: false, rank: null, payout: null },
    ]);
  });

  it('open: no players yet', async () => {
    const { body } = await get('/api/matches/3');
    expect(body).toMatchObject({ state: 'open', players: [], result: null, playerCount: 0, pot: '0' });
  });

  it('voided, draw and team win results', async () => {
    const v = (await get('/api/matches/4')).body;
    expect(v.result).toMatchObject({ outcome: 'voided', voidReason: 'not enough players', prize: '0', fee: '0', winningSide: null });
    expect(v.players[0]).toMatchObject({ payout: '25000000', rank: null });
    const d = (await get('/api/matches/5')).body;
    expect(d.result).toMatchObject({ outcome: 'draw', voidReason: 'draw', winningSide: null, avgA: 50, avgB: 50, prize: '0', fee: '0' });
    const t = (await get('/api/matches/6')).body;
    expect(t.result).toMatchObject({ outcome: 'settled', winningSide: 2, avgA: -120, avgB: 340, prize: '48750000' });
    expect(t.players.map((p: any) => p.side).sort()).toEqual([1, 2]);
    expect(t.players.every((p: any) => p.rank === null)).toBe(true);
    for (const m of [v, d, t]) same(m.result, RESULT);
  });

  it('404 with { error } for unknown or malformed ids', async () => {
    for (const p of ['/api/matches/999', '/api/clans/999']) {
      const r = await get(p);
      expect(r.status).toBe(404);
      same(r.body, ['error']);
      expect(typeof r.body.error).toBe('string');
    }
    expect((await get('/api/matches/abc')).status).toBe(400);
    expect((await get('/api/nope')).status).toBe(404);
    same((await get('/api/nope')).body, ['error']);
  });
});

describe('clans', () => {
  it('GET /api/clans matches ClanListResponse', async () => {
    const { body } = await get('/api/clans');
    same(body, ['clans']);
    body.clans.forEach((c: unknown) => same(c, CLAN));
    expect(body.clans[0]).toEqual({ id: 1, name: 'bulls', leader: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8', leaderUsername: 'alice', open: true, members: 1, wins: 0, losses: 0, draws: 0, weeklyPnlBps: 1000 });
  });

  it('GET /api/clans/:id matches ClanDetail', async () => {
    const { body } = await get('/api/clans/2');
    same(body, [...CLAN, 'memberList', 'wars']);
    body.memberList.forEach((m: unknown) => same(m, MEMBER));
    body.wars.forEach((m: unknown) => same(m, SUMMARY));
    expect(body.memberList).toEqual([{ address: '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC', username: 'bob', isLeader: true, weeklyPnlBps: -1000 }]);
    expect(body.wars.map((m: any) => m.id)).toEqual([6, 5]);
    expect(body.open).toBe(false);
  });
});

describe('GET /api/leaderboard', () => {
  it('matches LeaderboardResponse', async () => {
    const { body } = await get('/api/leaderboard?window=7d');
    same(body, ['window', 'byPnl', 'byWins']);
    [...body.byPnl, ...body.byWins].forEach((r: unknown) => same(r, LB_ROW));
    expect(body.window).toBe('7d');
    expect(body.byPnl.map((r: any) => [r.username, r.pnlBps])).toEqual([['alice', 1000], ['bob', -1000]]);
    expect(body.byWins[0]).toEqual({ address: expect.stringMatching(ADDR), username: 'alice', clan: { id: 1, name: 'bulls' }, pnlBps: 1000, wins: 1, matches: 2 });
    expect(body.byWins[1]).toMatchObject({ username: 'bob', wins: 1, matches: 2 });
    expect((await get('/api/leaderboard')).body.window).toBe('7d');
    expect((await get('/api/leaderboard?window=2d')).status).toBe(400);
  });
});

describe('GET /api/vault', () => {
  it('matches VaultResponse, newest event first', async () => {
    const { body } = await get('/api/vault');
    same(body, VAULT);
    for (const k of ['balance', 'totalDeposited', 'totalFromFees', 'totalFunded']) expect(body[k]).toMatch(UNITS);
    body.recent.forEach((e: unknown) => same(e, VAULT_EVENT));
    expect(body.recent).toEqual([
      { kind: 'funded', amount: '2000000', matchId: 3, source: null, from: null, ts: 1_000_950, txHash: '0xtx10' },
      { kind: 'fees', amount: '750000', matchId: null, source: null, from: null, ts: 1_000_950, txHash: '0xtx10' },
      { kind: 'deposited', amount: '9000000', matchId: null, source: 'bot', from: '0x90F79bf6EB2c4f870365E785982E1f101E93b906', ts: 1_000_950, txHash: '0xtx10' },
    ]);
  });
});

describe('GET /api/user/:address', () => {
  it('matches UserResponse with every outcome', async () => {
    const { body } = await get(`/api/user/${ALICE}`);
    same(body, USER);
    body.history.forEach((h: unknown) => same(h, HISTORY));
    expect(body).toMatchObject({ address: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8', username: 'alice', clan: { id: 1, name: 'bulls' }, claimable: '48750000' });
    expect(body.history.map((h: any) => [h.matchId, h.format, h.outcome, h.payout, h.rank, h.pnlBps])).toEqual([
      [6, 'clanwar', 'lost', '0', null, null],
      [5, 'clanwar', 'draw', '0', null, null],
      [2, 'room', 'pending', null, null, null],
      [1, 'duel', 'won', '48750000', 1, 1000],
    ]);
    const bob = (await get(`/api/user/${BOB}`)).body;
    expect(bob.history.map((h: any) => h.outcome)).toEqual(['won', 'draw', 'void', 'pending', 'lost']);
  });

  it('returns an empty profile for an unknown address and 400 for junk', async () => {
    const { body } = await get(`/api/user/${CAROL}`);
    expect(body).toEqual({ address: '0x90F79bf6EB2c4f870365E785982E1f101E93b906', username: null, clan: null, claimable: '0', history: [] });
    expect((await get('/api/user/0x123')).status).toBe(400);
  });
});

describe('POST /api/link', () => {
  it('returns { ok, username } and binds the wallet', async () => {
    const acct = privateKeyToAccount(('0x' + '22'.repeat(32)) as `0x${string}`);
    w.store.seeUser(777, 'dave');
    const code = createLinkCode(w.store, 777);
    const signature = await acct.signMessage({ message: linkMessage(code) });
    const r = await post('/api/link', { code, address: acct.address, signature });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true, username: 'dave' });
    expect(w.store.user(777)?.address).toBe(acct.address.toLowerCase());
  });

  it('answers errors as { error }', async () => {
    const r = await post('/api/link', { code: 'NOPENOPE', address: ALICE, signature: '0x00' });
    expect(r.status).toBe(404);
    same(r.body, ['error']);
    expect((await post('/api/link', {})).status).toBe(400);
  });
});

describe('dev routes', () => {
  it('POST /dev/bot returns the replies, /dev/hl moves mock equity, /dev/link binds', async () => {
    const r = await post('/dev/bot', { chatId: -500, chatType: 'group', from: { id: 101, username: 'alice' }, text: '/claim' });
    expect(r.body).toEqual({ replies: [{ chatId: -500, text: 'You have 48.75 USDC waiting.\nClaim it: https://perpduel.test/claim' }] });
    const hl = await post(`/dev/hl/${CAROL}`, { accountValue: 42, positions: [{ coin: 'btc', szi: 1, entryPx: 10 }], netFlow: -5 });
    expect(hl.body).toMatchObject({ accountValue: 42, netFlow: -5 });
    expect(await w.hl.accountValue(CAROL)).toBe(42);
    expect((await post(`/dev/hl/${CAROL}`, { accountValue: -1 })).status).toBe(400);
    expect((await post('/dev/link', { tgId: 900, username: 'eve', address: CAROL })).body).toMatchObject({ ok: true, username: 'eve' });
    expect((await post('/dev/bot', { text: 1 })).status).toBe(400);
    expect((await get('/api/trade/status?address=' + ALICE)).status).toBe(404);
  });

  it('do not exist unless switched on', async () => {
    const cfg = loadConfig({ PORT: '0' });
    const off = new Api({ cfg, dep: DEP, store: w.store, chain: w.chain, hl: w.hl, boards: w.boards, stats: w.stats, bot: w.bot, game: w.game, trading: null, botUsername: () => '' });
    await off.listen();
    const b = `http://127.0.0.1:${(off.server.address() as AddressInfo).port}`;
    const call = (p: string) => fetch(b + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).then((r) => r.status);
    expect(await call('/dev/bot')).toBe(404);
    expect(await call('/dev/link')).toBe(404);
    expect(await call(`/dev/hl/${ALICE}`)).toBe(404);
    expect((await fetch(b + '/dev/outbox')).status).toBe(404);
    await off.close();
  });
});
