// Fee flywheel, the outflow budget, automatic events and bounties.
import { describe, expect, it } from 'vitest';
import { OutflowBudget } from '../src/budget.js';
import { EventScheduler, FUND_LEAD_SEC } from '../src/events.js';
import { Flywheel, type FlywheelConfig } from '../src/flywheel.js';
import { DAY, USDC, WEEK } from '../src/game/rules.js';
import { builderRewardsFrom } from '../src/hl/real.js';
import { Indexer } from '../src/indexer.js';
import { ALICE, BOB, CAROL, log, makeWorld, matchCreated } from './helpers.js';

const DAVE = '0x15d34aaf54267db7d7c367839aaf71a00a2c6a65';
const ERIN = '0x9965507d1a55bcc2695c58ba16fb37d819b0a4dc';
const FEES = '0x00000000000000000000000000000000000fee01';
const MONDAY = 950_400; // Monday 00:00 UTC on the fake chain's calendar

function setup() {
  const w = makeWorld();
  const ix = new Indexer(w.store, { blockNumber: async () => 0, logs: async () => [], blockTs: async () => 0 }, { deployBlock: 0, range: 10, now: async () => 0 });
  const at = (ts: number, ...logs: ReturnType<typeof log>[]) => logs.forEach((l) => ix.apply(l, ts, ts));
  const budget = new OutflowBudget(w.store);
  const events = new EventScheduler(w.store, w.chain, w.game, budget, { eventsEnabled: true, eventLeadMin: 60, webUrl: 'https://perpduel.test' }, (m) => w.logs.push(m));
  const users: [number, string, string][] = [
    [101, ALICE, 'alice'],
    [102, BOB, 'bob'],
    [103, CAROL, 'carol'],
    [104, DAVE, 'dave'],
    [105, ERIN, 'erin'],
  ];
  for (const [id, a, n] of users) {
    w.store.linkUser(id, a, n);
    w.store.seeChat(-500, 'group', id);
  }
  /** A settled 25 USDC duel in chat -500. */
  const duel = async (id: number, winner: string, loser: string, ts: number) => {
    w.store.setMatchOrigin(id, -500, 'duel', 101);
    at(
      ts - 900,
      matchCreated(id, { startTs: BigInt(ts - 900), endTs: BigInt(ts) }),
      log('arena', 'Joined', { matchId: BigInt(id), player: winner, side: 1 }),
      log('arena', 'Joined', { matchId: BigInt(id), player: loser, side: 1 }),
    );
    at(ts, log('arena', 'Settled', { matchId: BigInt(id), ranked: [winner, loser], pnlBps: [500n, -500n], prize: 48_750_000n, fee: 1_250_000n }));
    for (const a of [winner, loser]) w.store.setPlayer(id, a, { e0: 1000, e0_ms: 1 });
    await w.game.applyPending(ts);
  };
  const outbox = (chat: number) => w.store.recentOutbox(chat).map((m) => m.text).reverse();
  return { ...w, at, budget, events, duel, outbox };
}

function wheel(w: ReturnType<typeof setup>, over: Partial<FlywheelConfig> = {}) {
  const cfg: FlywheelConfig = { revenueSweep: true, operatorUsdcReserve: 2n * USDC, sweepMinUsdc: 1n * USDC, tokenFeeSenders: [FEES], builderAddress: null, logRange: 1000, ...over };
  return new Flywheel(w.store, w.chain, w.hl, cfg, w.game, (m) => w.logs.push(m));
}

describe('OutflowBudget', () => {
  const V = 1000n * USDC; // cap 80 USDC a week, group bounty budget 10 USDC

  it('caps all automatic outflow at 8% of the vault per rolling 7 days', () => {
    const w = setup();
    const t0 = 2_000_000;
    const ask = (now: number, want = 30n * USDC) => w.budget.grant({ kind: 'fnf', want, vault: V, now, chatId: -500 });
    const pay = (now: number, amount: bigint) => w.budget.record({ kind: 'fnf', amount, now, matchId: 1, chatId: -500, tx: '0x' });
    expect(w.budget.cap(V)).toBe(80n * USDC);
    expect(ask(t0)).toEqual({ amount: 30n * USDC, reason: null });
    pay(t0, 30n * USDC);
    pay(t0 + DAY, 30n * USDC);
    expect(w.budget.used7d(t0 + DAY)).toBe(60n * USDC);
    expect(ask(t0 + 2 * DAY)).toEqual({ amount: 20n * USDC, reason: 'trimmed to the weekly automatic outflow cap' });
    pay(t0 + 2 * DAY, 20n * USDC);
    expect(ask(t0 + 3 * DAY)).toEqual({ amount: 0n, reason: 'weekly automatic outflow cap reached' });
    // The window rolls: exactly 7 days after the first payout it no longer counts.
    expect(w.budget.remaining(V, t0 + WEEK - 1)).toBe(0n);
    expect(w.budget.remaining(V, t0 + WEEK)).toBe(30n * USDC);
    expect(ask(t0 + WEEK + DAY).amount).toBe(30n * USDC);
    expect(w.budget.remaining(V, t0 + 3 * WEEK)).toBe(80n * USDC);
  });

  it('never grants more than the vault holds, and nothing from an empty one', () => {
    const w = setup();
    expect(w.budget.grant({ kind: 'sparring', want: 5n * USDC, vault: 0n, now: 1 }).amount).toBe(0n);
    expect(w.budget.grant({ kind: 'finale', want: 500n * USDC, vault: 100n * USDC, now: 1 }).amount).toBe(100n * USDC);
    expect(w.budget.grant({ kind: 'sparring', want: 0n, vault: V, now: 1 }).amount).toBe(0n);
  });

  it('bounties: 1% of the vault per group and one payout per player per 7 days', () => {
    const w = setup();
    const t0 = 2_000_000;
    const ask = (address: string, now: number, chatId = -500, want = 6n * USDC) => w.budget.grant({ kind: 'bounty', want, vault: V, now, chatId, address });
    expect(ask(ALICE, t0).amount).toBe(6n * USDC);
    w.budget.record({ kind: 'bounty', amount: 6n * USDC, now: t0, matchId: 1, chatId: -500, address: ALICE, tx: '0x' });
    expect(ask(ALICE, t0 + DAY)).toEqual({ amount: 0n, reason: 'one bounty payout per player per 7 days' });
    expect(ask(ALICE.toUpperCase().replace('0X', '0x'), t0 + DAY).amount).toBe(0n);
    expect(ask(BOB, t0 + DAY)).toEqual({ amount: 4n * USDC, reason: 'trimmed to the group bounty budget' });
    w.budget.record({ kind: 'bounty', amount: 4n * USDC, now: t0 + DAY, matchId: 2, chatId: -500, address: BOB, tx: '0x' });
    expect(ask(CAROL, t0 + 2 * DAY)).toEqual({ amount: 0n, reason: 'group bounty budget for the week is spent' });
    // Another group has its own budget. The same player is still on the 7 day rule there.
    expect(ask(CAROL, t0 + 2 * DAY, -600).amount).toBe(6n * USDC);
    expect(ask(ALICE, t0 + 2 * DAY, -600).amount).toBe(0n);
    expect(ask(ALICE, t0 + WEEK).amount).toBe(6n * USDC);
  });

  it('bounties count against the 8% cap, the finale does not', () => {
    const w = setup();
    const t0 = 2_000_000;
    w.budget.record({ kind: 'fnf', amount: 78n * USDC, now: t0, matchId: 1, chatId: -500, tx: '0x' });
    w.budget.record({ kind: 'finale', amount: 100n * USDC, now: t0, matchId: 2, chatId: null, tx: '0x' });
    expect(w.budget.used7d(t0)).toBe(78n * USDC);
    expect(w.budget.grant({ kind: 'bounty', want: 6n * USDC, vault: V, now: t0, chatId: -500, address: ALICE })).toEqual({ amount: 2n * USDC, reason: 'trimmed to the weekly automatic outflow cap' });
    expect(w.budget.grant({ kind: 'finale', want: 100n * USDC, vault: V, now: t0 }).amount).toBe(100n * USDC);
  });
});

describe('Flywheel', () => {
  it('collects match fees into the vault whenever there are some', async () => {
    const w = setup();
    const f = wheel(w, { revenueSweep: false });
    await f.tick();
    expect(w.chain.collected).toBe(0);
    w.chain.claimableFees = 1_500_000n;
    await f.tick();
    await f.tick();
    expect(w.chain.collected).toBe(1);
    expect(w.chain.vault.totalFromFees).toBe(1_500_000n);
    expect(w.game.vaultBalance).toBe(w.chain.vault.balance);
  });

  it('does nothing without an operator key', async () => {
    const w = setup();
    w.chain.operator = false;
    w.chain.claimableFees = 5n;
    w.chain.operatorUsdc = 100n * USDC;
    await wheel(w).tick();
    expect([w.chain.collected, w.chain.deposits.length]).toEqual([0, 0]);
  });

  it('sweeps operator USDC above the reserve, tagged by where it came from', async () => {
    const w = setup();
    const f = wheel(w);
    w.chain.operatorUsdc = 10n * USDC;
    await f.tick(); // first run: everything already there is bot revenue
    expect(w.chain.deposits).toEqual([{ amount: 8n * USDC, source: 'bot' }]);
    expect(w.chain.operatorUsdc).toBe(2n * USDC);
    // 3 USDC arrives from the token fee wallet, 4 from somewhere else.
    w.chain.block = 110;
    w.chain.inflows.push({ from: FEES, amount: 3n * USDC, block: 105 }, { from: CAROL, amount: 4n * USDC, block: 106 });
    w.chain.operatorUsdc += 7n * USDC;
    w.chain.time += 60;
    await f.tick();
    await f.tick();
    expect(w.chain.deposits.slice(1)).toEqual([
      { amount: 3n * USDC, source: 'token' },
      { amount: 4n * USDC, source: 'bot' },
    ]);
    expect(w.store.sweeps(10).map((s) => [s.amount, s.source, s.tx])).toEqual([
      ['4000000', 'bot', '0xdeposit3'],
      ['3000000', 'token', '0xdeposit2'],
      ['8000000', 'bot', '0xdeposit1'],
    ]);
    expect(w.store.kvGet('sweep.pending.token')).toBe('0');
  });

  it('leaves amounts under the threshold alone', async () => {
    const w = setup();
    const f = wheel(w, { sweepMinUsdc: 5n * USDC });
    w.chain.operatorUsdc = 6n * USDC; // 4 above the reserve
    await f.tick();
    expect(w.chain.deposits).toEqual([]);
    w.chain.operatorUsdc = 7n * USDC;
    await f.tick();
    expect(w.chain.deposits).toEqual([{ amount: 5n * USDC, source: 'bot' }]);
  });

  it('is idempotent: a sweep that landed but was not logged is logged once and never resent', async () => {
    const w = setup();
    const f = wheel(w);
    w.chain.operatorUsdc = 10n * USDC;
    const real = w.chain.vaultDeposit.bind(w.chain);
    w.chain.vaultDeposit = async (amount, source) => {
      await real(amount, source);
      throw new Error('connection reset after broadcast');
    };
    await f.tick();
    expect(w.store.sweeps(10)).toEqual([]);
    expect(w.store.kvGet('sweep.intent')).toContain('"amount":"8000000"');
    w.chain.vaultDeposit = real;
    await f.tick();
    await f.tick();
    expect(w.chain.deposits).toEqual([{ amount: 8n * USDC, source: 'bot' }]);
    expect(w.store.sweeps(10).map((s) => [s.amount, s.source, s.tx])).toEqual([['8000000', 'bot', null]]);
    expect(w.store.kvGet('sweep.intent')).toBe('');
  });

  it('a sweep that never landed is retried, once', async () => {
    const w = setup();
    const f = wheel(w);
    w.chain.operatorUsdc = 10n * USDC;
    w.chain.failDeposit = new Error('rpc down');
    await f.tick();
    expect(w.chain.deposits).toEqual([]);
    w.chain.failDeposit = null;
    await f.tick();
    await f.tick();
    expect(w.chain.deposits).toEqual([{ amount: 8n * USDC, source: 'bot' }]);
    expect(w.store.sweeps(10).length).toBe(1);
  });

  it('the same sweep key cannot be logged twice', () => {
    const w = setup();
    w.store.addSweep({ key: 'k', ts: 1, amount: '5', source: 'bot', tx: '0xa' });
    w.store.addSweep({ key: 'k', ts: 2, amount: '5', source: 'bot', tx: '0xb' });
    expect(w.store.sweeps(10).map((s) => s.tx)).toEqual(['0xa']);
  });

  it('builder meter: null with no builder, and null when Hyperliquid does not report the field', async () => {
    const w = setup();
    expect(await wheel(w).builderMeter()).toBeNull();
    expect(await wheel(w, { builderAddress: FEES }).builderMeter()).toBeNull();
    expect(builderRewardsFrom({ builderRewards: '12.5' })).toBe(12.5);
    expect(builderRewardsFrom({ builderRewards: 0 })).toBe(0);
    expect(builderRewardsFrom({ cumVlm: '100' })).toBeNull();
    expect(builderRewardsFrom({ builderRewards: 'soon' })).toBeNull();
    expect(builderRewardsFrom(null)).toBeNull();
  });
});

describe('automatic events', () => {
  const SPAR = MONDAY + 18 * 3600;

  it('does nothing until a group turns events on', async () => {
    const w = setup();
    w.chain.time = SPAR - 3000;
    await w.events.tick();
    expect(w.chain.created).toEqual([]);
  });

  it('opens Daily Sparring on chain time, once, and announces it', async () => {
    const w = setup();
    w.store.setEvents(-500, true);
    w.chain.time = SPAR - 3601;
    await w.events.tick();
    expect(w.chain.created).toEqual([]); // not inside the lead time yet
    w.chain.time = SPAR - 3000;
    await w.events.tick();
    await w.events.tick();
    expect(w.chain.created).toEqual([{ kind: 'ffa', stake: 5n * USDC, startTs: SPAR, duration: 3600, maxPlayers: 32, payoutBps: [10_000] }]);
    w.at(SPAR - 2990, matchCreated(1, { startTs: BigInt(SPAR), endTs: BigInt(SPAR + 3600), maxPlayers: 32 }));
    expect(w.store.match(1)).toMatchObject({ chat_id: -500, format: 'room', event_kind: 'sparring', state: 'open' });
    const post = w.outbox(-500);
    expect(post.length).toBe(1);
    expect(post[0]).toContain('DAILY DRAW is on the schedule. 5 USDC to get in, 1h of trading. Winner takes all.');
    expect(post[0]).toContain('High noon in 50m.');
    expect(post[0]).toContain('https://perpduel.test/m/1');
    expect(post[0]).toContain('Keeper-scored');
    expect(post[0]).not.toMatch(/—|–/);
  });

  it('funds at the bell only with 4 or more fighters, through the budget', async () => {
    const w = setup();
    w.chain.vault = { ...w.chain.vault, balance: 1000n * USDC };
    w.store.setEvents(-500, true);
    w.chain.time = SPAR - 3000;
    await w.events.tick();
    const joins = (n: number) => [ALICE, BOB, CAROL, DAVE].slice(0, n).map((p) => log('arena', 'Joined', { matchId: 1n, player: p, side: 1 }));
    w.at(SPAR - 2900, matchCreated(1, { startTs: BigInt(SPAR), endTs: BigInt(SPAR + 3600), maxPlayers: 32, stake: 5n * USDC }), ...joins(3));
    w.chain.time = SPAR - FUND_LEAD_SEC;
    await w.events.tick();
    expect(w.chain.funded).toEqual([]); // 3 in: wait, a fourth can still make the bell
    w.at(SPAR - 5, log('arena', 'Joined', { matchId: 1n, player: DAVE, side: 1 }));
    w.chain.time = SPAR - 4;
    await w.events.tick();
    await w.events.tick();
    // 0.25% of a 1000 USDC vault.
    expect(w.chain.funded).toEqual([{ matchId: 1, amount: 2_500_000n }]);
    expect(w.store.match(1)?.event_funded).toBe(1);
    expect(w.budget.used7d(w.chain.time)).toBe(2_500_000n);
    expect(w.outbox(-500).at(-1)).toBe('The prize vault drops 2.5 USDC into ROOM #1. Daily Draw is funded.');
    expect(w.store.matchEvents(1).map((e) => e.kind)).toContain('bounty');
  });

  it('runs unfunded with fewer than 4 at the bell', async () => {
    const w = setup();
    w.store.setEvents(-500, true);
    w.chain.time = SPAR - 3000;
    await w.events.tick();
    w.at(
      SPAR - 2900,
      matchCreated(1, { startTs: BigInt(SPAR), endTs: BigInt(SPAR + 3600), maxPlayers: 32 }),
      log('arena', 'Joined', { matchId: 1n, player: ALICE, side: 1 }),
      log('arena', 'Joined', { matchId: 1n, player: BOB, side: 1 }),
    );
    w.chain.time = SPAR + 1;
    await w.events.tick();
    expect(w.chain.funded).toEqual([]);
    expect(w.store.match(1)?.event_funded).toBe(2);
  });

  it('skips funding when the weekly cap is spent', async () => {
    const w = setup();
    w.store.setEvents(-500, true);
    w.chain.time = SPAR - 3000;
    await w.events.tick();
    w.at(
      SPAR - 2900,
      matchCreated(1, { startTs: BigInt(SPAR), endTs: BigInt(SPAR + 3600), maxPlayers: 32 }),
      ...[ALICE, BOB, CAROL, DAVE].map((p) => log('arena', 'Joined', { matchId: 1n, player: p, side: 1 })),
    );
    w.budget.record({ kind: 'fnf', amount: 60_000n, now: SPAR - DAY, matchId: 9, chatId: -500, tx: '0x' }); // 8% of 750000
    w.chain.time = SPAR - 5;
    await w.events.tick();
    expect(w.chain.funded).toEqual([]);
    expect(w.store.match(1)?.event_funded).toBe(2);
    expect(w.logs.join('\n')).toContain('weekly automatic outflow cap reached');
  });

  it('Friday Night Fights and Clan Sunday follow the UTC schedule', async () => {
    const w = setup();
    w.store.setEvents(-500, true);
    const FNF = MONDAY + 4 * DAY + 20 * 3600;
    w.chain.time = FNF - 600;
    await w.events.tick();
    expect(w.chain.created).toEqual([{ kind: 'ffa', stake: 10n * USDC, startTs: FNF, duration: DAY, maxPlayers: 32, payoutBps: [6000, 3000, 1000] }]);
    w.at(FNF - 590, matchCreated(1, { startTs: BigInt(FNF), endTs: BigInt(FNF + DAY), maxPlayers: 32 }));
    expect(w.store.match(1)).toMatchObject({ format: 'tournament', event_kind: 'fnf' });
    expect(w.outbox(-500)[0]).toContain('Top 3 get paid: 60 / 30 / 10.');

    // Clan Sunday needs two clans with members in the group.
    const SUN = MONDAY + 6 * DAY + 16 * 3600;
    w.chain.time = SUN - 600;
    await w.events.tick();
    expect(w.chain.created.length).toBe(1);
    expect(w.store.kvGet(`event.-500.clansunday.${SUN}`)).toBe('skipped');
  });

  it('Clan Sunday pits the top two clans by clan Elo', async () => {
    const w = setup();
    w.store.setEvents(-500, true);
    w.at(
      MONDAY,
      log('clans', 'ClanCreated', { clanId: 1n, name: 'bulls', leader: ALICE, open: true }),
      log('clans', 'Joined', { clanId: 1n, member: ALICE }),
      log('clans', 'ClanCreated', { clanId: 2n, name: 'bears', leader: BOB, open: true }),
      log('clans', 'Joined', { clanId: 2n, member: BOB }),
      log('clans', 'ClanCreated', { clanId: 3n, name: 'crabs', leader: CAROL, open: true }),
      log('clans', 'Joined', { clanId: 3n, member: CAROL }),
    );
    w.game.state.clan(3).rating = 1100;
    w.game.state.clan(2).rating = 1040;
    expect(w.events.clanPair(-500)).toEqual([3, 2]);
    const SUN = MONDAY + 6 * DAY + 16 * 3600;
    w.chain.time = SUN - 600;
    await w.events.tick();
    expect(w.chain.created).toEqual([{ kind: 'team', stake: 10n * USDC, startTs: SUN, duration: 4 * 3600, perSide: 5, clanA: 3, clanB: 2 }]);
    expect(w.outbox(-500)[0]).toContain('SUNDAY RANGE WAR is on the schedule. crabs vs bears.');
  });

  it('is off with the global switch, without an operator, or when the operator cannot fund', async () => {
    const w = setup();
    w.store.setEvents(-500, true);
    w.chain.time = SPAR - 3000;
    const off = new EventScheduler(w.store, w.chain, w.game, w.budget, { eventsEnabled: false, eventLeadMin: 60, webUrl: 'x' });
    await off.tick();
    w.chain.vaultOperator = false;
    await w.events.tick();
    expect(w.chain.created).toEqual([]);
    expect(w.logs.join('\n')).toContain('not a vault operator');
    expect(off.upcoming(w.chain.time, 750_000n)).toEqual([]);
  });

  it('the finale is skipped when nobody has 10 rated fights', async () => {
    const w = setup();
    await w.duel(1, ALICE, BOB, MONDAY + 1000);
    const end = MONDAY + 28 * DAY;
    w.chain.time = end - DAY - 600;
    await w.events.tick();
    expect(w.events.finaleInvites()).toEqual([]);
    expect(w.store.kvGet('finale.1')).toBe('skipped');
    expect(w.events.finaleMatchId(1)).toBeNull();
  });

  it('the finale invites the top 8 with 10 or more rated fights by DM', async () => {
    const w = setup();
    await w.duel(1, ALICE, BOB, MONDAY + 1000);
    for (const a of [ALICE, BOB]) w.game.state.player(a).rated = 10;
    w.game.state.player(CAROL).rated = 9;
    expect(w.events.finaleInvites()).toEqual([ALICE, BOB]);
    const end = MONDAY + 28 * DAY;
    w.chain.time = end - DAY - 600;
    await w.events.tick();
    expect(w.chain.created).toEqual([{ kind: 'ffa', stake: 1n * USDC, startTs: end - DAY, duration: DAY, maxPlayers: 8, payoutBps: [5000, 3000, 2000] }]);
    expect(w.events.finaleMatchId(1)).toBe(1);
    expect(w.outbox(101)[0]).toContain('SEASON 1 FINALE. You made the top 8.');
    expect(w.outbox(102).length).toBe(1);
    expect(w.outbox(103)).toEqual([]);
  });
});

describe('bounties', () => {
  /** alice beats three different fighters: streak 3, bounty on. */
  async function hunted() {
    const w = setup();
    const t = MONDAY + 10_000;
    await w.duel(1, ALICE, BOB, t);
    await w.duel(2, ALICE, CAROL, t + 1000);
    await w.duel(3, ALICE, DAVE, t + 2000);
    w.chain.time = t + 3000;
    return w;
  }
  const open = (w: ReturnType<typeof setup>, id: number, a: string, b: string, startTs: number, stake = 25n * USDC) => {
    w.store.setMatchOrigin(id, -500, 'duel', 101);
    w.at(
      startTs - 200,
      matchCreated(id, { startTs: BigInt(startTs), endTs: BigInt(startTs + 900), stake }),
      log('arena', 'Joined', { matchId: BigInt(id), player: a, side: 1 }),
      log('arena', 'Joined', { matchId: BigInt(id), player: b, side: 1 }),
    );
  };

  it('three straight wins over three fighters puts a bounty on a player', async () => {
    const w = await hunted();
    expect(w.game.player(ALICE)).toMatchObject({ streak: 3, bounty: true });
    w.game.vaultBalance = 750_000n;
    expect(w.game.bountyOn(ALICE)).toBe('3750'); // 0.5% of the vault
    expect(w.game.bountyOn(BOB)).toBeNull();
  });

  it("is sponsored into the holder's next duel just before the bell, once", async () => {
    const w = await hunted();
    const start = w.chain.time + 300;
    open(w, 4, ALICE, ERIN, start);
    await w.events.tick();
    expect(w.chain.funded).toEqual([]); // too early
    w.chain.time = start - FUND_LEAD_SEC;
    await w.events.tick();
    await w.events.tick();
    expect(w.chain.funded).toEqual([{ matchId: 4, amount: 3750n }]);
    expect(w.store.match(4)).toMatchObject({ bounty_on: ALICE, bounty_amount: '3750', bounty_checked: 1 });
    expect(w.outbox(-500).at(-1)).toContain('@alice');
    expect(w.store.outflowsSince(0).map((o) => [o.kind, o.amount, o.address, o.chat_id])).toEqual([['bounty', '3750', ALICE, -500]]);
  });

  it('is capped at the match stake', async () => {
    const w = await hunted();
    const start = w.chain.time + 300;
    open(w, 4, ALICE, ERIN, start, 2000n);
    w.chain.time = start - 5;
    await w.events.tick();
    expect(w.chain.funded).toEqual([{ matchId: 4, amount: 2000n }]);
  });

  it('pays one bounty per player per 7 days', async () => {
    const w = await hunted();
    let start = w.chain.time + 300;
    open(w, 4, ALICE, ERIN, start);
    w.chain.time = start - 5;
    await w.events.tick();
    start += 2000;
    open(w, 5, ALICE, BOB, start);
    w.chain.time = start - 5;
    await w.events.tick();
    expect(w.chain.funded.map((f) => f.matchId)).toEqual([4]);
    expect(w.logs.join('\n')).toContain('no bounty on match 5: one bounty payout per player per 7 days');
  });

  it('needs a challenger within 300 rating points', async () => {
    const w = await hunted();
    w.game.state.player(ERIN).rating = 700;
    const start = w.chain.time + 300;
    open(w, 4, ALICE, ERIN, start);
    w.chain.time = start - 5;
    await w.events.tick();
    expect(w.chain.funded).toEqual([]);
    expect(w.store.match(4)?.bounty_checked).toBe(1);
  });

  it('ignores duels with no bounty holder, a missing opponent, or events off globally', async () => {
    const w = await hunted();
    const start = w.chain.time + 300;
    open(w, 4, BOB, CAROL, start);
    w.store.setMatchOrigin(5, -500, 'duel', 101);
    w.at(start - 200, matchCreated(5, { startTs: BigInt(start), endTs: BigInt(start + 900) }), log('arena', 'Joined', { matchId: 5n, player: ALICE, side: 1 }));
    w.chain.time = start - 5;
    await w.events.tick();
    w.chain.time = start + 1;
    await w.events.tick();
    expect(w.chain.funded).toEqual([]);
  });
});
