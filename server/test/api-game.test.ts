// HTTP shapes of the game layer: GAME.md section 10 is the contract the web app builds against.
import type { AddressInfo } from 'node:net';
import { privateKeyToAccount } from 'viem/accounts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Api, RateLimiter } from '../src/api.js';
import { OutflowBudget } from '../src/budget.js';
import { loadConfig, type Deployment } from '../src/config.js';
import { EventScheduler } from '../src/events.js';
import { Flywheel } from '../src/flywheel.js';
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

const PLAYER_REF = ['address', 'username', 'tier', 'rating'];
const LADDER_ROW = [...PLAYER_REF, 'rank', 'level', 'wins', 'losses', 'streak', 'belt', 'bounty'];
const TAPE = [...PLAYER_REF, 'level', 'wins', 'losses', 'streak', 'peakLev', 'liquidated', 'h2h'];
const MATCH_EVENT = ['ts', 'kind', 'text', 'address'];
const EVENT_KINDS = ['start', 'lead', 'liq', 'half', 'final', 'comeback', 'result', 'join', 'bounty', 'belt'];
const PROFILE = [...PLAYER_REF, 'level', 'xp', 'xpNext', 'peakTier', 'record', 'streak', 'bestStreak', 'ratedMatches', 'belt', 'bounty', 'badges', 'allBadges', 'nemesis', 'rivals', 'clan', 'recent', 'totalWon'];
const SEASON = ['number', 'startTs', 'endTs'];
const A = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8';
const B = '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC';

const keys = (o: unknown) => Object.keys(o as object).sort();
const same = (o: unknown, expected: string[]) => expect(keys(o)).toEqual([...expected].sort());

const w = makeWorld();
let api: Api;
let base = '';
const get = async (path: string) => {
  const res = await fetch(base + path);
  return { status: res.status, body: (await res.json()) as any };
};
const post = async (path: string, body: unknown) => {
  const res = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, body: (await res.json()) as any };
};

beforeAll(async () => {
  w.store.linkUser(101, ALICE, 'alice');
  w.store.linkUser(102, BOB, 'bob');
  w.store.seeChat(-500, 'group', 101);
  w.store.setChatTitle(-500, 'The Gym');
  w.chain.time = 1_002_000;
  w.hl.set(ALICE, { accountValue: 1500 });
  const ix = new Indexer(w.store, { blockNumber: async () => 0, logs: async () => [], blockTs: async () => 0 }, { deployBlock: 0, range: 10, now: async () => 0 });
  const at = (ts: number, ...logs: ReturnType<typeof log>[]) => logs.forEach((l) => ix.apply(l, ts, ts));
  // Two settled duels between the same pair in one group, one win each, then a clan war.
  w.store.setMatchOrigin(10, -500, 'duel', 101);
  w.store.setMatchOrigin(11, -500, 'duel', 102);
  at(
    1_000_000,
    log('clans', 'ClanCreated', { clanId: 1n, name: 'bulls', leader: ALICE, open: true }),
    log('clans', 'Joined', { clanId: 1n, member: ALICE }),
    log('clans', 'ClanCreated', { clanId: 2n, name: 'bears', leader: BOB, open: false }),
    log('clans', 'Joined', { clanId: 2n, member: BOB }),
    matchCreated(10, { startTs: 1_000_000n, endTs: 1_000_900n }),
    log('arena', 'Joined', { matchId: 10n, player: ALICE, side: 1 }),
    log('arena', 'Joined', { matchId: 10n, player: BOB, side: 1 }),
  );
  at(
    1_000_950,
    log('arena', 'Credited', { matchId: 10n, player: ALICE, amount: 48_750_000n }),
    log('arena', 'Settled', { matchId: 10n, ranked: [ALICE, BOB], pnlBps: [1000n, -500n], prize: 48_750_000n, fee: 1_250_000n }),
  );
  at(
    1_001_000,
    matchCreated(11, { startTs: 1_001_000n, endTs: 1_001_900n }),
    log('arena', 'Joined', { matchId: 11n, player: ALICE, side: 1 }),
    log('arena', 'Joined', { matchId: 11n, player: BOB, side: 1 }),
  );
  at(
    1_001_950,
    log('arena', 'Credited', { matchId: 11n, player: BOB, amount: 48_750_000n }),
    log('arena', 'Settled', { matchId: 11n, ranked: [BOB, ALICE], pnlBps: [400n, -300n], prize: 48_750_000n, fee: 1_250_000n }),
  );
  at(
    1_001_960,
    matchCreated(12, { mode: 1, clanA: 1n, clanB: 2n, maxPlayers: 3, payoutBps: [], startTs: 1_001_000n, endTs: 1_001_900n }),
    log('arena', 'Joined', { matchId: 12n, player: ALICE, side: 1 }),
    log('arena', 'Joined', { matchId: 12n, player: BOB, side: 2 }),
    log('arena', 'TeamSettled', { matchId: 12n, winningSide: 1, avgA: 250n, avgB: -100n, prize: 48_750_000n, fee: 1_250_000n }),
  );
  for (const id of [10, 11, 12]) for (const a of [ALICE, BOB]) w.store.setPlayer(id, a, { e0: 1000, e0_ms: 1 });
  w.store.setPlayer(11, BOB, { late_snapshot: 1 });
  w.store.setStat(10, ALICE, { peak_lev: 3.5, series: JSON.stringify([[1_000_010, 100], [1_000_600, 900]]) });
  w.store.setStat(10, BOB, { peak_lev: 12, liquidated: 1, series: JSON.stringify([[1_000_010, -50]]) });
  w.store.addSweep({ key: 's1', ts: 1_001_500, amount: '4000000', source: 'bot', tx: '0xsweep' });
  await w.game.applyPending(w.chain.time);

  const cfg = loadConfig({ PORT: '0', DEV_BOT: '1', MOCK_HL: '1', RPC_URL: 'http://private.rpc:8545', PUBLIC_RPC_URL: 'https://rpc.public.example', EVENTS_ENABLED: '1' });
  const budget = new OutflowBudget(w.store);
  const events = new EventScheduler(w.store, w.chain, w.game, budget, cfg);
  const flywheel = new Flywheel(w.store, w.chain, w.hl, cfg, w.game);
  api = new Api({ cfg, dep: DEP, store: w.store, chain: w.chain, hl: w.hl, boards: w.boards, stats: w.stats, bot: w.bot, game: w.game, events, flywheel, budget, trading: null, botUsername: () => '' });
  await api.listen();
  base = `http://127.0.0.1:${(api.server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await api.close();
});

describe('GET /api/config additions', () => {
  it('hands out the public RPC url only, the season and the dev wallet flag', async () => {
    const { body } = await get('/api/config');
    expect(body).toMatchObject({ publicRpcUrl: 'https://rpc.public.example', rpcUrl: 'https://rpc.public.example', minRatedEquityUsd: 100, eventsEnabled: true, devWallet: true });
    expect(JSON.stringify(body)).not.toContain('private.rpc');
    same(body.season, SEASON);
    // Season 1 starts the Monday on or before the first rated match (1_000_950 -> 950_400).
    expect(body.season).toEqual({ number: 1, startTs: 950_400, endTs: 950_400 + 28 * 86_400 });
  });
});

describe('GET /api/me', () => {
  it('says whether a wallet is linked and would be rated', async () => {
    const me = (await get(`/api/me?address=${ALICE}`)).body;
    same(me, ['linked', 'username', 'equityUsd', 'rated']);
    expect(me).toEqual({ linked: true, username: 'alice', equityUsd: 1500, rated: true });
    expect((await get(`/api/me?address=${CAROL}`)).body).toEqual({ linked: false, username: null, equityUsd: 0, rated: false });
    w.hl.set(BOB, { accountValue: 99 });
    expect((await get(`/api/me?address=${BOB}`)).body).toMatchObject({ linked: true, equityUsd: 99, rated: false });
    expect((await get('/api/me')).status).toBe(400);
  });
});

describe('GET /api/profile/:address', () => {
  it('matches Profile with real values', async () => {
    const { body } = await get(`/api/profile/${ALICE}`);
    same(body, PROFILE);
    // Duel 10: +20 -> 1020. Duel 11: lost at E = 0.557: -22 -> 998. Clan war 12: 998 vs 1002, E = 0.494: +20 -> 1018.
    expect(body).toMatchObject({ address: A, username: 'alice', tier: 'Unranked', rating: 1018, peakTier: 'Unranked', ratedMatches: 3, streak: 0, bestStreak: 1, belt: false, bounty: null, nemesis: null, rivals: [], clan: { id: 1, name: 'bulls' }, totalWon: '48750000' });
    expect(body.record).toEqual({ wins: 2, losses: 1, draws: 0 });
    // XP: 90 (win, first of the day, first_blood) + 15 (clean win at 3.5x) + 20 (played) + 45 (played + clan war win) = 170.
    expect([body.xp, body.level, body.xpNext]).toEqual([170, 2, 300]);
    expect(body.badges).toEqual([{ id: 'first_blood', name: 'First Blood', desc: 'Won a rated match for the first time.', earnedTs: 1_000_950 }]);
    expect(body.allBadges.length).toBe(20);
    body.allBadges.forEach((b: unknown) => same(b, ['id', 'name', 'desc']));
    body.recent.forEach((r: unknown) => same(r, ['matchId', 'format', 'rank', 'pnlBps', 'delta', 'ts']));
    expect(body.recent).toEqual([
      { matchId: 12, format: 'clanwar', rank: null, pnlBps: 0, delta: 20, ts: 1_001_960 },
      { matchId: 11, format: 'duel', rank: 2, pnlBps: -300, delta: -22, ts: 1_001_950 },
      { matchId: 10, format: 'duel', rank: 1, pnlBps: 1000, delta: 20, ts: 1_000_950 },
    ]);
  });

  it('an address the game has never seen gets an empty profile, junk gets 400', async () => {
    const { body } = await get(`/api/profile/${CAROL}`);
    same(body, PROFILE);
    expect(body).toMatchObject({ rating: null, tier: 'Unranked', level: 1, xp: 0, xpNext: 100, ratedMatches: 0, badges: [], recent: [], totalWon: '0', clan: null });
    expect((await get('/api/profile/0x12')).status).toBe(400);
  });
});

describe('ladders', () => {
  it('GET /api/ladder returns { season, rows: LadderRow[] }', async () => {
    const { body } = await get('/api/ladder');
    same(body, ['season', 'rows']);
    same(body.season, SEASON);
    body.rows.forEach((r: unknown) => same(r, LADDER_ROW));
    expect(body.rows).toEqual([
      { address: A, username: 'alice', tier: 'Unranked', rating: 1018, rank: 1, level: 2, wins: 2, losses: 1, streak: 0, belt: false, bounty: null },
      { address: B, username: 'bob', tier: 'Unranked', rating: 982, rank: 2, level: 2, wins: 1, losses: 2, streak: 1, belt: true, bounty: null },
    ]);
    expect((await get('/api/ladder?scope=season&limit=1')).body.rows.length).toBe(1);
    expect((await get('/api/ladder?scope=global&limit=50')).body.rows.length).toBe(2);
    expect((await get('/api/ladder?scope=weekly')).status).toBe(400);
    expect((await get('/api/ladder?limit=0')).status).toBe(400);
  });

  it('GET /api/clans/ladder ranks clans by clan Elo', async () => {
    const { body } = await get('/api/clans/ladder');
    same(body, ['rows']);
    body.rows.forEach((r: unknown) => same(r, ['id', 'name', 'rating', 'wins', 'losses', 'draws', 'members']));
    expect(body.rows.map((r: any) => [r.name, r.rating, r.members])).toEqual([['bulls', 1016, 1], ['bears', 984, 1]]);
    // The id route still works next to it.
    expect((await get('/api/clans/1')).body.name).toBe('bulls');
  });

  it('GET /api/season', async () => {
    const { body } = await get('/api/season');
    same(body, [...SEASON, 'top', 'finaleMatchId']);
    expect(body).toMatchObject({ number: 1, startTs: 950_400, finaleMatchId: null });
    body.top.forEach((r: unknown) => same(r, LADDER_ROW));
    expect(body.top.map((r: any) => r.username)).toEqual(['alice', 'bob']);
  });
});

describe('GET /api/h2h', () => {
  it('is oriented to the a and b that were asked for', async () => {
    const { body } = await get(`/api/h2h?a=${ALICE}&b=${BOB}`);
    same(body, ['a', 'b', 'aWins', 'bWins', 'marginBps', 'rivalry', 'last']);
    same(body.a, PLAYER_REF);
    same(body.b, PLAYER_REF);
    // Margin for alice: (1000 - -500) + (-300 - 400) = 800.
    expect(body).toMatchObject({ a: { username: 'alice' }, b: { username: 'bob' }, aWins: 1, bWins: 1, marginBps: 800, rivalry: false });
    body.last.forEach((r: unknown) => same(r, ['matchId', 'ts', 'winner', 'aPnlBps', 'bPnlBps', 'stake']));
    expect(body.last).toEqual([
      { matchId: 11, ts: 1_001_950, winner: B, aPnlBps: -300, bPnlBps: 400, stake: '25000000' },
      { matchId: 10, ts: 1_000_950, winner: A, aPnlBps: 1000, bPnlBps: -500, stake: '25000000' },
    ]);
    const flip = (await get(`/api/h2h?a=${BOB}&b=${ALICE}`)).body;
    expect(flip).toMatchObject({ a: { username: 'bob' }, aWins: 1, bWins: 1, marginBps: -800 });
    expect(flip.last[0]).toMatchObject({ aPnlBps: 400, bPnlBps: -300 });
    const none = (await get(`/api/h2h?a=${ALICE}&b=${CAROL}`)).body;
    expect(none).toMatchObject({ aWins: 0, bWins: 0, marginBps: 0, rivalry: false, last: [] });
    expect((await get(`/api/h2h?a=${ALICE}&b=${ALICE}`)).status).toBe(400);
    expect((await get(`/api/h2h?a=${ALICE}`)).status).toBe(400);
  });
});

describe('belts and events', () => {
  it('GET /api/belts', async () => {
    const { body } = await get('/api/belts');
    same(body, ['rows']);
    body.rows.forEach((r: unknown) => same(r, ['chatTitle', 'holder', 'defences', 'sinceTs']));
    // alice took it in duel 10, bob took it off her in duel 11.
    expect(body.rows).toEqual([{ chatTitle: 'The Gym', holder: { address: B, username: 'bob', tier: 'Unranked', rating: 982 }, defences: 0, sinceTs: 1_001_950 }]);
  });

  it('GET /api/events lists the schedule', async () => {
    const { body } = await get('/api/events');
    same(body, ['upcoming']);
    body.upcoming.forEach((e: unknown) => same(e, ['kind', 'name', 'startTs', 'matchId', 'bonus']));
    const by = Object.fromEntries(body.upcoming.map((e: any) => [e.kind, e]));
    // Chain time 1_002_000 is Monday 14:20 UTC. Vault 0.75 USDC: 0.25% = 1875, 3% = 22500, 2% = 15000, finale 10% = 75000.
    expect(by.sparring).toEqual({ kind: 'sparring', name: 'Daily Draw', startTs: 950_400 + 18 * 3600, matchId: null, bonus: '1875' });
    expect(by.fnf).toMatchObject({ name: 'Friday Showdown', startTs: 950_400 + 4 * 86_400 + 20 * 3600, bonus: '22500' });
    expect(by.clansunday).toMatchObject({ name: 'Sunday Range War', startTs: 950_400 + 6 * 86_400 + 16 * 3600, bonus: '15000' });
    expect(by.finale).toMatchObject({ name: 'Season Finale', startTs: 950_400 + 27 * 86_400, matchId: null, bonus: '75000' });
    expect(body.upcoming.map((e: any) => e.startTs)).toEqual([...body.upcoming.map((e: any) => e.startTs)].sort((x: number, y: number) => x - y));
  });
});

describe('GET /api/matches/:id additions', () => {
  it('settled duel: ticker, tape, series, rating deltas, belt', async () => {
    const { body } = await get('/api/matches/10');
    for (const k of ['events', 'tape', 'series', 'ratingDeltas', 'late', 'belt', 'bounty']) expect(body).toHaveProperty(k);
    body.events.forEach((e: any) => {
      same(e, MATCH_EVENT);
      expect(EVENT_KINDS).toContain(e.kind);
    });
    expect(body.events.map((e: any) => e.kind)).toEqual(['belt']);
    expect(body.events[0]).toMatchObject({ ts: 1_000_950, address: A, text: '@alice is the first Sheriff of this group and wears the Star.' });
    body.tape.forEach((t: unknown) => same(t, TAPE));
    expect(body.tape).toEqual([
      { address: A, username: 'alice', tier: 'Unranked', rating: 1018, level: 2, wins: 2, losses: 1, streak: 0, peakLev: 3.5, liquidated: false, h2h: '1-1' },
      { address: B, username: 'bob', tier: 'Unranked', rating: 982, level: 2, wins: 1, losses: 2, streak: 1, peakLev: 12, liquidated: true, h2h: '1-1' },
    ]);
    expect(body.series).toEqual([
      { address: A, points: [[1_000_010, 100], [1_000_600, 900]] },
      { address: B, points: [[1_000_010, -50]] },
    ]);
    body.ratingDeltas.forEach((r: unknown) => same(r, ['address', 'delta', 'before', 'after', 'rated']));
    expect([...body.ratingDeltas].sort((x: any, y: any) => y.delta - x.delta)).toEqual([
      { address: A, delta: 20, before: 1000, after: 1020, rated: true },
      { address: B, delta: -20, before: 1000, after: 980, rated: true },
    ]);
    expect(body.late).toBe(false);
    expect(body.belt).toEqual({ holder: { address: B, username: 'bob', tier: 'Unranked', rating: 982 } });
    expect(body.bounty).toBeNull();
  });

  it('late is true when a snapshot was taken late, and a sponsored bounty shows', async () => {
    w.store.setMatch(11, { bounty_on: BOB, bounty_amount: '5000000' });
    const { body } = await get('/api/matches/11');
    expect(body.late).toBe(true);
    expect(body.bounty).toEqual({ on: { address: B, username: 'bob', tier: 'Unranked', rating: 982 }, amount: '5000000' });
    expect(body.ratingDeltas.map((r: any) => r.delta).sort()).toEqual([-22, 22]);
    // A clan war has no head-to-head string and no belt.
    const war = (await get('/api/matches/12')).body;
    expect(war.tape.map((t: any) => t.h2h)).toEqual([null, null]);
    expect(war.belt).toBeNull();
  });
});

describe('GET /api/vault additions', () => {
  it('reports the builder-fee meter as null without a builder, the outflow cap and the sweep log', async () => {
    const { body } = await get('/api/vault');
    expect(body.botRevenueAccruedUsd).toBeNull();
    expect(body.autoOutflow7d).toBe('0');
    expect(body.autoCap7d).toBe('60000'); // 8% of 750000
    body.sweeps.forEach((s: unknown) => same(s, ['ts', 'amount', 'source', 'tx']));
    expect(body.sweeps).toEqual([{ ts: 1_001_500, amount: '4000000', source: 'bot', tx: '0xsweep' }]);
  });
});

describe('POST /api/link', () => {
  it('takes the code in any case and DMs the user when the link lands', async () => {
    const acct = privateKeyToAccount(('0x' + '33'.repeat(32)) as `0x${string}`);
    w.store.seeUser(777, 'dave');
    const code = createLinkCode(w.store, 777);
    // The web signs what linkMessage() builds, whatever case the code had in its url.
    expect(linkMessage(code.toLowerCase())).toBe(linkMessage(code));
    const signature = await acct.signMessage({ message: linkMessage(code.toLowerCase()) });
    const r = await post('/api/link', { code: code.toLowerCase(), address: acct.address, signature });
    expect(r.body).toEqual({ ok: true, username: 'dave' });
    expect(w.store.user(777)?.address).toBe(acct.address.toLowerCase());
    const dm = w.store.recentOutbox(777).map((m) => m.text);
    expect(dm.length).toBe(1);
    expect(dm[0]).toMatch(/^Wallet linked: 0x[0-9a-fA-F]{4}\.\.[0-9a-fA-F]{4}\./);
  });

  it('also accepts a client that signed the lowercase code itself', async () => {
    const acct = privateKeyToAccount(('0x' + '44'.repeat(32)) as `0x${string}`);
    const code = createLinkCode(w.store, 778);
    const signature = await acct.signMessage({ message: `PerpDuel link: ${code.toLowerCase()}` });
    expect((await post('/api/link', { code: code.toLowerCase(), address: acct.address, signature })).status).toBe(200);
    // A wrong signer is still refused.
    const code2 = createLinkCode(w.store, 779);
    const bad = await post('/api/link', { code: code2, address: ALICE, signature });
    expect(bad.status).toBe(401);
  });

  it('is rate limited per client', async () => {
    let last = 0;
    for (let i = 0; i < 25; i++) last = (await post('/api/link', {})).status;
    expect(last).toBe(429);
    expect((await get('/api/config')).status).toBe(200); // reads are not limited
  });
});

describe('RateLimiter', () => {
  it('allows max per window per key and resets with the clock', () => {
    let now = 0;
    const rl = new RateLimiter(3, 1000, () => now);
    expect([rl.allow('a'), rl.allow('a'), rl.allow('a'), rl.allow('a')]).toEqual([true, true, true, false]);
    expect(rl.allow('b')).toBe(true);
    now = 999;
    expect(rl.allow('a')).toBe(false);
    now = 1000;
    expect(rl.allow('a')).toBe(true);
  });
});
