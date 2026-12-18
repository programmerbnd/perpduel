// The live poll, the game service on top of sqlite, the game commands and small hardening bits.
import { describe, expect, it } from 'vitest';
import { linkButton } from '../src/bot/telegram.js';
import { MENU_COMMANDS } from '../src/bot/core.js';
import { loadConfig } from '../src/config.js';
import { Store } from '../src/db.js';
import { Game } from '../src/game/service.js';
import { Indexer } from '../src/indexer.js';
import { LiveTracker, MOMENT_MAX, SERIES_CAP, addSample, leverageOf, pollEvery } from '../src/live.js';
import { TradingService } from '../src/trading/service.js';
import { ALICE, BOB, CAROL, log, makeWorld, matchCreated } from './helpers.js';

const DAVE = '0x15d34aaf54267db7d7c367839aaf71a00a2c6a65';
const MONDAY = 950_400;

function setup() {
  const w = makeWorld();
  const ix = new Indexer(w.store, { blockNumber: async () => 0, logs: async () => [], blockTs: async () => 0 }, { deployBlock: 0, range: 10, now: async () => 0 });
  const at = (ts: number, ...logs: ReturnType<typeof log>[]) => logs.forEach((l) => ix.apply(l, ts, ts));
  const users: [number, string, string][] = [
    [101, ALICE, 'alice'],
    [102, BOB, 'bob'],
    [103, CAROL, 'carol'],
    [104, DAVE, 'dave'],
  ];
  for (const [id, a, n] of users) {
    w.store.linkUser(id, a, n);
    w.store.seeChat(-500, 'group', id);
  }
  const duel = async (id: number, winner: string, loser: string, ts: number, o: { stake?: bigint; pnl?: [number, number]; apply?: boolean } = {}) => {
    w.store.setMatchOrigin(id, -500, 'duel', 101);
    const pnl = o.pnl ?? [500, -500];
    at(
      ts - 900,
      matchCreated(id, { startTs: BigInt(ts - 900), endTs: BigInt(ts), stake: o.stake ?? 25_000_000n }),
      log('arena', 'Joined', { matchId: BigInt(id), player: winner, side: 1 }),
      log('arena', 'Joined', { matchId: BigInt(id), player: loser, side: 1 }),
    );
    at(
      ts,
      log('arena', 'Credited', { matchId: BigInt(id), player: winner, amount: 48_750_000n }),
      log('arena', 'Settled', { matchId: BigInt(id), ranked: [winner, loser], pnlBps: pnl.map(BigInt), prize: 48_750_000n, fee: 1_250_000n }),
    );
    for (const a of [winner, loser]) w.store.setPlayer(id, a, { e0: 1000, e0_ms: 1 });
    if (o.apply !== false) await w.game.applyPending(ts);
  };
  /** A running duel with both start snapshots taken at 1000 USD. */
  const live = (id: number, duration: number) => {
    const start = w.chain.time;
    w.store.setMatchOrigin(id, -500, 'duel', 101);
    at(
      start - 10,
      matchCreated(id, { startTs: BigInt(start), endTs: BigInt(start + duration) }),
      log('arena', 'Joined', { matchId: BigInt(id), player: ALICE, side: 1 }),
      log('arena', 'Joined', { matchId: BigInt(id), player: BOB, side: 1 }),
    );
    for (const a of [ALICE, BOB]) {
      w.hl.set(a, { accountValue: 1000 });
      w.store.setPlayer(id, a, { e0: 1000, e0_ms: start * 1000 });
    }
    w.store.setMatch(id, { snap_done: 1 });
    return start;
  };
  const tracker = new LiveTracker(w.store, w.boards, w.hl, w.chain, { minPollSec: 2 }, (m) => w.logs.push(m));
  const outbox = (chat: number) => w.store.recentOutbox(chat).map((m) => m.text).reverse();
  const kinds = (id: number) => w.store.matchEvents(id).map((e) => e.kind);
  return { ...w, at, duel, live, tracker, outbox, kinds };
}

describe('live helpers', () => {
  it('series stays under the cap and keeps the newest point', () => {
    let s: [number, number][] = [];
    for (let i = 0; i < 1000; i++) s = addSample(s, i, i * 2);
    expect(s.length).toBeLessThanOrEqual(SERIES_CAP);
    expect(s.length).toBeGreaterThan(SERIES_CAP / 2 - 1);
    expect(s[0]).toEqual([0, 0]);
    expect(s.at(-1)).toEqual([999, 1998]);
    expect(s.map((p) => p[0])).toEqual([...s.map((p) => p[0])].sort((a, b) => a - b));
  });

  it('leverage is notional over account value', () => {
    expect(leverageOf(5000, 1000)).toBe(5);
    expect(leverageOf(0, 1000)).toBe(0);
    expect(leverageOf(100, 0)).toBe(1000);
    expect(leverageOf(12_345, 1000)).toBe(12.35);
  });

  it('polls about 120 times a match, never faster than the floor', () => {
    expect(pollEvery(600, 10)).toBe(10);
    expect(pollEvery(3600, 10)).toBe(30);
    expect(pollEvery(7 * 86_400, 10)).toBe(300);
  });
});

describe('LiveTracker', () => {
  it('records peak leverage and a pnl series per player', async () => {
    const w = setup();
    const start = w.live(1, 3600);
    w.chain.time = start + 30;
    w.hl.set(ALICE, { accountValue: 1100, positions: [{ coin: 'BTC', szi: 0.1, entryPx: 60_000 }] }); // 6000 notional on 1100
    await w.tracker.tick();
    w.chain.time = start + 60;
    w.hl.set(ALICE, { accountValue: 1200, positions: [{ coin: 'BTC', szi: 0.05, entryPx: 60_000 }] }); // 2.5x now
    await w.tracker.tick();
    const a = w.store.stat(1, ALICE)!;
    expect(a.peak_lev).toBe(5.45);
    expect(a.liquidated).toBe(0);
    expect(JSON.parse(a.series!)).toEqual([[start + 30, 1000], [start + 60, 2000]]);
    expect(w.store.stat(1, BOB)).toMatchObject({ peak_lev: 0 });
    expect(w.game.series(1)).toEqual([
      { address: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8', points: [[start + 30, 1000], [start + 60, 2000]] },
      { address: '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC', points: [[start + 30, 0], [start + 60, 0]] },
    ]);
  });

  it('ignores matches that are not running yet or have no start snapshot', async () => {
    const w = setup();
    const start = w.live(1, 3600);
    w.store.setMatch(1, { snap_done: 0 });
    w.chain.time = start + 30;
    await w.tracker.tick();
    w.store.setMatch(1, { snap_done: 1 });
    w.chain.time = start - 1;
    await w.tracker.tick();
    w.chain.time = start + 3600;
    await w.tracker.tick();
    expect(w.store.stat(1, ALICE)).toBeUndefined();
  });

  it('calls a liquidation at once, stores the flag, and says it once', async () => {
    const w = setup();
    const start = w.live(1, 3600);
    w.hl.set(BOB, { positions: [{ coin: 'ETH', szi: 5, entryPx: 3000 }] });
    w.chain.time = start + 30;
    await w.tracker.tick();
    expect(w.store.stat(1, BOB)).toMatchObject({ peak_lev: 15, liquidated: 0 });
    w.hl.set(BOB, { accountValue: 20, positions: [], liquidated: ['ETH'] });
    w.chain.time = start + 60;
    await w.tracker.tick();
    w.chain.time = start + 200;
    await w.tracker.tick();
    expect(w.store.stat(1, BOB)?.liquidated).toBe(1);
    const liq = w.outbox(-500).filter((t) => t.startsWith('LIQUIDATED'));
    expect(liq).toEqual(['LIQUIDATED. @bob just got wiped in DUEL #1. Somebody fetch the undertaker. No rating gain from this one.']);
    expect(w.store.matchEvents(1).find((e) => e.kind === 'liq')).toMatchObject({ address: BOB, ts: start + 60 });
  });

  it('lead change needs 60s in front, and the first leader is not a change', async () => {
    const w = setup();
    const start = w.live(1, 3600);
    const step = async (t: number, a: number, b: number) => {
      w.chain.time = start + t;
      w.hl.set(ALICE, { accountValue: a });
      w.hl.set(BOB, { accountValue: b });
      await w.tracker.tick();
    };
    await step(30, 1020, 1000); // alice in front
    await step(100, 1020, 1000); // held 70s: she is the leader, nothing to announce
    expect(w.kinds(1)).toEqual([]);
    await step(130, 1020, 1040); // bob goes in front
    await step(170, 1020, 1040); // only 40s
    expect(w.kinds(1)).toEqual([]);
    await step(200, 1020, 1040); // 70s
    expect(w.kinds(1)).toEqual(['lead']);
    expect(w.outbox(-500)).toEqual(['LEAD CHANGE in DUEL #1. @bob takes over at +4.00%, @alice is chasing at +2.00%.']);
    // A gap under 0.5 points is nobody's lead.
    await step(230, 1042, 1040);
    await step(330, 1042, 1040);
    expect(w.kinds(1)).toEqual(['lead']);
  });

  it('a new leader who was down 5 points or more is a comeback', async () => {
    const w = setup();
    const start = w.live(1, 3600);
    const step = async (t: number, a: number, b: number) => {
      w.chain.time = start + t;
      w.hl.set(ALICE, { accountValue: a });
      w.hl.set(BOB, { accountValue: b });
      await w.tracker.tick();
    };
    await step(30, 1080, 1000);
    await step(100, 1080, 1000); // alice leads, bob 8 points down
    await step(130, 1080, 1100);
    await step(200, 1080, 1100);
    expect(w.outbox(-500)).toEqual(['COMEBACK. @bob was down 8.00 points in DUEL #1 and now leads at +10.00%. Do not blink.']);
    expect(w.store.matchEvents(1)[0]).toMatchObject({ kind: 'comeback', address: BOB });
  });

  it('halfway board and final minute, each once', async () => {
    const w = setup();
    const start = w.live(1, 3600);
    w.hl.set(ALICE, { accountValue: 1100 });
    w.chain.time = start + 1800;
    await w.tracker.tick();
    w.chain.time = start + 1830;
    await w.tracker.tick();
    expect(w.outbox(-500)).toEqual(['HALFWAY. DUEL #1 | 30m left\n1. @alice +10.00%\n2. @bob 0.00%']);
    w.chain.time = start + 3540;
    await w.tracker.tick();
    w.chain.time = start + 3570;
    await w.tracker.tick();
    expect(w.kinds(1)).toEqual(['half', 'final']);
    expect(w.outbox(-500)[1]).toBe('FINAL MINUTE. DUEL #1 closes in 60s. @alice leads at +10.00%. Last chance to draw.');
  });

  it('matches under 10 minutes skip the halfway board and lead changes', async () => {
    const w = setup();
    const start = w.live(1, 300);
    const step = async (t: number, a: number, b: number) => {
      w.chain.time = start + t;
      w.hl.set(ALICE, { accountValue: a });
      w.hl.set(BOB, { accountValue: b });
      await w.tracker.tick();
    };
    await step(10, 1050, 1000);
    await step(80, 1050, 1000);
    await step(90, 1050, 1100);
    await step(160, 1050, 1100);
    expect(w.kinds(1)).toEqual([]);
    await step(245, 1050, 1100);
    expect(w.kinds(1)).toEqual(['final']);
  });

  it('rate limits: one moment per 90s and 6 per match, liquidations exempt', async () => {
    const w = setup();
    const start = w.live(1, 2 * 3600);
    let t = 0;
    const flip = async (aLeads: boolean, gap: number) => {
      w.hl.set(ALICE, { accountValue: aLeads ? 1100 : 1000 });
      w.hl.set(BOB, { accountValue: aLeads ? 1000 : 1100 });
      for (const dt of [gap, 200]) {
        t += dt;
        w.chain.time = start + t;
        await w.tracker.tick();
      }
    };
    await flip(true, 200); // first leader, silent
    await flip(false, 200); // comeback 1 (bob was 10 points down)
    expect(w.kinds(1).length).toBe(1);
    t += 300;
    for (let i = 0; i < 9; i++) await flip(i % 2 === 0 ? false : true, 300);
    const sent = w.kinds(1).filter((k) => k !== 'liq');
    expect(sent.length).toBe(MOMENT_MAX);
    // The cap does not gag a liquidation.
    w.hl.set(BOB, { positions: [{ coin: 'ETH', szi: 1, entryPx: 3000 }] });
    w.chain.time = start + t + 400;
    await w.tracker.tick();
    w.hl.set(BOB, { positions: [], liquidated: ['ETH'] });
    w.chain.time = start + t + 700;
    await w.tracker.tick();
    expect(w.kinds(1).filter((k) => k === 'liq').length).toBe(1);
    expect(w.kinds(1).length).toBe(MOMENT_MAX + 1);
  });

  it('a moment inside 90s of the last one is dropped', async () => {
    const w = setup();
    const start = w.live(1, 3600);
    const step = async (t: number, a: number, b: number) => {
      w.chain.time = start + t;
      w.hl.set(ALICE, { accountValue: a });
      w.hl.set(BOB, { accountValue: b });
      await w.tracker.tick();
    };
    await step(100, 1020, 1000);
    await step(200, 1020, 1000); // alice is the leader
    await step(1740, 1020, 1040); // bob in front
    await step(1800, 1020, 1040); // lead change confirmed in the same poll the halfway board is due
    expect(w.kinds(1)).toEqual(['lead']);
    await step(1900, 1020, 1040);
    expect(w.kinds(1)).toEqual(['lead']); // the halfway board is not sent late
  });

  it('survives a restart: state lives in sqlite', async () => {
    const w = setup();
    const start = w.live(1, 3600);
    w.hl.set(ALICE, { accountValue: 1100 });
    w.chain.time = start + 1800;
    await w.tracker.tick();
    const again = new LiveTracker(w.store, w.boards, w.hl, w.chain, { minPollSec: 2 });
    w.chain.time = start + 1900;
    await again.tick();
    expect(w.kinds(1)).toEqual(['half']);
  });
});

describe('Game service', () => {
  it('applies each settled match once and a full recompute lands on the same state', async () => {
    const w = setup();
    const t = MONDAY + 5000;
    await w.duel(1, ALICE, BOB, t);
    await w.duel(2, BOB, ALICE, t + 1000);
    await w.duel(3, ALICE, CAROL, t + 2000);
    expect(await w.game.applyPending(t + 3000)).toBe(0);
    const snap = () => [ALICE, BOB, CAROL].map((a) => w.game.profile(a));
    const before = snap();
    expect(before[0]).toMatchObject({ ratedMatches: 3, record: { wins: 2, losses: 1, draws: 0 } });
    const fresh = new Game(w.store, { minRatedEquityUsd: 100, mockHl: true }, w.hl);
    await fresh.recompute();
    expect([ALICE, BOB, CAROL].map((a) => fresh.profile(a))).toEqual(before);
    expect(fresh.belts()).toEqual(w.game.belts());
    expect(w.store.gameResults(1).length).toBe(2);
  });

  it('boot recomputes when the game tables are empty but settled matches exist', async () => {
    const w = setup();
    await w.duel(1, ALICE, BOB, MONDAY + 5000, { apply: false });
    const g = new Game(w.store, { minRatedEquityUsd: 100, mockHl: true }, w.hl);
    await g.boot();
    expect(g.profile(ALICE)).toMatchObject({ rating: 1020, ratedMatches: 1 });
    // A second boot loads what is stored and changes nothing.
    const g2 = new Game(w.store, { minRatedEquityUsd: 100, mockHl: true }, w.hl);
    await g2.boot();
    expect(g2.profile(ALICE)).toEqual(g.profile(ALICE));
  });

  it('a voided match changes nothing', async () => {
    const w = setup();
    w.at(MONDAY, matchCreated(1), log('arena', 'Joined', { matchId: 1n, player: ALICE, side: 1 }), log('arena', 'Voided', { matchId: 1n, reason: 'not enough players' }));
    await w.game.applyPending(MONDAY + 10);
    expect(w.game.profile(ALICE)).toMatchObject({ rating: null, xp: 0, ratedMatches: 0 });
    expect(w.store.match(1)?.game_applied).toBe(1);
  });

  it('an unlinked wallet or one under the equity floor makes the match an exhibition', async () => {
    const w = setup();
    const erin = '0x9965507d1a55bcc2695c58ba16fb37d819b0a4dc';
    await w.duel(1, ALICE, erin, MONDAY + 5000);
    expect(w.game.ratingDeltas(1).map((r) => [r.delta, r.rated])).toEqual([[0, false], [0, false]]);
    await w.duel(2, ALICE, BOB, MONDAY + 6000, { apply: false });
    w.store.setPlayer(2, BOB, { e0: 99 });
    await w.game.applyPending(MONDAY + 6000);
    expect(w.game.ratingDeltas(2).every((r) => !r.rated && r.delta === 0)).toBe(true);
    expect(w.game.profile(ALICE)).toMatchObject({ rating: null, ratedMatches: 0 });
  });

  it('stored liquidation and leverage feed the rating: no gain when liquidated, less at high leverage', async () => {
    const w = setup();
    await w.duel(1, ALICE, BOB, MONDAY + 5000, { apply: false });
    w.store.setStat(1, ALICE, { liquidated: 1 });
    await w.game.applyPending(MONDAY + 5000);
    const by = Object.fromEntries(w.game.ratingDeltas(1).map((r) => [r.address.toLowerCase(), r.delta]));
    expect(by).toEqual({ [ALICE]: 0, [BOB]: -20 });
    await w.duel(2, CAROL, DAVE, MONDAY + 6000, { apply: false });
    w.store.setStat(2, CAROL, { peak_lev: 25 });
    await w.game.applyPending(MONDAY + 6000);
    expect(w.game.ratingDeltas(2).find((r) => r.address.toLowerCase() === CAROL)?.delta).toBe(10); // 20 at R = 0.5
  });

  it('a rematch won by the first loser earns Paid in Full', async () => {
    const w = setup();
    await w.duel(1, ALICE, BOB, MONDAY + 5000);
    w.store.setMatchExtra(2, { rematch_of: 1 });
    await w.duel(2, BOB, ALICE, MONDAY + 6500);
    expect(w.game.profile(BOB).badges.map((b) => b.id)).toContain('paid_in_full');
    expect(w.game.profile(ALICE).badges.map((b) => b.id)).not.toContain('paid_in_full');
  });

  it('the sampled series decides Rope a Dope', async () => {
    const w = setup();
    const end = MONDAY + 5000;
    await w.duel(1, ALICE, BOB, end, { apply: false });
    // At 75% of the 900s match alice was behind. She won anyway.
    w.store.setStat(1, ALICE, { series: JSON.stringify([[end - 600, -300], [end - 230, -200], [end - 10, 450]]) });
    w.store.setStat(1, BOB, { series: JSON.stringify([[end - 600, 100], [end - 230, 150], [end - 10, -400]]) });
    await w.game.applyPending(end);
    expect(w.game.profile(ALICE).badges.map((b) => b.id)).toContain('rope_a_dope');
  });
});

describe('game commands', () => {
  async function seasoned() {
    const w = setup();
    const t = MONDAY + 5000;
    await w.duel(1, ALICE, BOB, t);
    await w.duel(2, ALICE, CAROL, t + 1000);
    await w.duel(3, ALICE, DAVE, t + 2000);
    await w.duel(4, BOB, ALICE, t + 3000, { pnl: [200, -100] });
    w.chain.time = t + 3600;
    return w;
  }

  it('/help and the Telegram menu list every game command', async () => {
    const w = setup();
    const help = await w.text('/help');
    for (const c of ['/profile', '/rank', '/h2h', '/star', '/rematch', '/season', '/badges', '/events', '/bounties']) {
      expect(help).toContain(c);
      expect(MENU_COMMANDS.map((m) => '/' + m.command)).toContain(c);
    }
    for (const m of MENU_COMMANDS) {
      expect(m.command).toMatch(/^[a-z0-9_]{1,32}$/);
      expect(m.description.length).toBeLessThanOrEqual(256);
      expect(m.description).not.toMatch(/—|–/);
    }
  });

  it('/profile shows rating, record, level and badges', async () => {
    const w = await seasoned();
    const t = await w.text('/profile');
    expect(t).toContain('@alice  Unranked');
    expect(t).toContain('Record 3W 1L 0D over 4 rated matches. Streak 0, best 3.');
    expect(t).toContain('Ranked after 5 rated matches: 1 to go.');
    expect(t).toMatch(/Badges 2\/20: .*First Blood/);
    expect(t).toContain('Hat Trick');
    expect(t).toContain('Won in the street: 146.25 USDC.');
    expect(await w.text('/profile @bob')).toContain('@bob  Unranked');
    expect(await w.text('/profile @nobody')).toContain('has not linked a wallet');
    expect(await w.text('/profile', { id: 999 })).toContain('/link');
  });

  it('/profile for someone with no rated fights says so', async () => {
    const w = setup();
    expect(await w.text('/profile')).toBe('@alice: no rated matches yet. Rated matches need a linked wallet and $100 of equity at high noon.');
  });

  it('/rank lists the ladder and where you stand', async () => {
    const w = await seasoned();
    const t = await w.text('/rank');
    const lines = t.split('\n');
    expect(lines[0]).toBe('THE LADDER, season 1');
    expect(lines[1]).toMatch(/^1\. @alice {2}\d+ Unranked {2}3W 1L$/);
    expect(lines[2]).toMatch(/^2\. @bob {2}\d+ Unranked {2}1W 1L \[star\]$/);
    expect(lines.at(-1)).toMatch(/^You: #1, \d+ Unranked\.$/);
    expect(await w.text('/rank', { id: 999 })).toContain('You: not linked.');
    expect(await setup().text('/rank')).toContain('The ladder is empty.');
  });

  it('/h2h gives the record from the asker side', async () => {
    const w = await seasoned();
    expect(await w.text('/h2h @bob')).toBe('@alice vs @bob: 1-1 over 2 rated duels.\n@alice is up 7.00 points on total margin.\nRivalry status at 5 duels: 3 to go.');
    expect(await w.text('/h2h @alice', { id: 102 })).toContain('@bob vs @alice: 1-1 over 2 rated duels.\n@alice is up 7.00 points');
    expect(await w.text('/h2h')).toBe('Usage: /h2h @user');
    expect(await w.text('/h2h @alice')).toContain('Pick someone else');
    expect(await w.text('/h2h @carol', { id: 102 })).toContain('no rated duels yet');
  });

  it('/star names the Sheriff of the group, /belt still works', async () => {
    const w = await seasoned();
    const t = await w.text('/star');
    expect(t).toContain('THE STAR: @bob is the Sheriff');
    expect(t).toContain('Kept 0 times, held for 10m.');
    expect(await w.text('/belt')).toBe(t); // the old name still works
    expect(t).toContain('10 USDC or more');
    expect(await w.text('/star', { chatId: -900 })).toContain('No Star in this group yet.');
    expect(await w.text('/star', { dm: true, id: 102 })).toContain('You hold a group Star.');
    expect(await w.text('/star', { dm: true })).toContain('You hold no Star.');
  });

  it('/rematch gives the loser 30 minutes to run it back on the same terms', async () => {
    const w = await seasoned();
    expect(await w.text('/rematch', { id: 102 })).toBe('Rematches are for the loser. You did not lose that one.');
    expect(await w.text('/rematch', { id: 103 })).toContain('Too late.'); // carol lost duel 2 long ago
    const t = await w.text('/rematch');
    expect(t).toContain('REMATCH. DUEL #1: @alice wants it back from @bob.');
    expect(t).toContain('Same terms as #4: 25 USDC each, 15m on the clock.');
    expect(t).toContain('https://perpduel.test/m/1');
    expect(w.chain.created.at(-1)).toMatchObject({ kind: 'ffa', stake: 25_000_000n, duration: 900, maxPlayers: 2, payoutBps: [10_000], startTs: w.chain.time + 300 });
    expect(await w.text('/rematch')).toContain('already on the schedule');
    expect(await w.text('/rematch', { dm: true })).toContain('in the group');
    expect(await w.text('/rematch', { id: 999 })).toContain('/link');
  });

  it('/rematch closes after the revenge window', async () => {
    const w = await seasoned();
    w.chain.time = MONDAY + 8000 + 30 * 60 + 1;
    expect(await w.text('/rematch')).toContain('Too late. The 30 minute revenge window on DUEL #4 has closed.');
    expect(w.chain.created).toEqual([]);
  });

  it('/season, /badges and /bounties', async () => {
    const w = await seasoned();
    const s = await w.text('/season');
    expect(s).toContain('SEASON 1.');
    expect(s).toContain('left of 28 days.');
    expect(s).toContain('1. @alice');
    const b = await w.text('/badges');
    expect(b).toContain('You have 2 of 20 badges.');
    expect(b).toContain('First Blood: Won a rated match for the first time.');
    expect(b).toContain('Still out there: ');
    expect(await w.text('/badges @bob')).toMatch(/^@bob has \d of 20 badges\./);
    expect(await w.text('/bounties')).toContain('No bounties out.');
    // carol goes on a run.
    const t = w.chain.time;
    await w.duel(5, CAROL, ALICE, t + 100);
    await w.duel(6, CAROL, BOB, t + 200);
    await w.duel(7, CAROL, DAVE, t + 300);
    w.chain.vault = { ...w.chain.vault, balance: 2_000_000_000n };
    const out = await w.text('/bounties');
    expect(out).toContain('WANTED\n@carol: 3 straight, 10 USDC');
    expect(await w.text('/profile @carol')).toContain('Bounty on their head: 10 USDC.');
  });

  it('/events is for group admins and global admins only', async () => {
    const w = setup();
    expect(await w.text('/events')).toContain('Automatic events are OFF in this group.');
    expect(await w.text('/events on')).toBe('Only group admins can switch automatic events.');
    expect(w.store.eventsOn(-500)).toBe(false);
    expect(await w.text('/events on', { isAdmin: true })).toContain('Automatic events are ON.');
    expect(w.store.eventChats()).toEqual([-500]);
    expect(await w.text('/events')).toContain('Automatic events are ON in this group.');
    expect(await w.text('/events off', { id: 1, username: 'boss' })).toContain('Automatic events are OFF.'); // global admin
    expect(w.store.eventsOn(-500)).toBe(false);
    expect(await w.text('/events on', { dm: true, isAdmin: true })).toContain('group thing');
  });

  it('remembers the group title for the belt list', async () => {
    const w = await seasoned();
    await w.text('/belt');
    expect(w.game.belts()[0]).toMatchObject({ chatTitle: 'The Gym' });
  });

  it('no game command uses an em dash or says trustless', async () => {
    const w = await seasoned();
    const cmds = ['/help', '/profile', '/profile @bob', '/rank', '/h2h @bob', '/star', '/belt', '/season', '/badges', '/badges @bob', '/events', '/bounties', '/rematch'];
    const out: string[] = [];
    for (const c of cmds) out.push(await w.text(c));
    out.push(await w.text('/events on', { isAdmin: true }), await w.text('/events off', { isAdmin: true }), await w.text('/star', { chatId: -900 }), await w.text('/rematch', { id: 102 }));
    const all = out.join('\n');
    expect(all).not.toMatch(/—|–/);
    expect(all.toLowerCase()).not.toContain('trustless');
    for (const o of out) expect(o.length).toBeGreaterThan(0);
  });
});

describe('telegram link buttons', () => {
  it('labels the last link by where it goes', () => {
    expect(linkButton('DUEL #4\nStake here:\nhttps://perpduel.gg/m/4\nKeeper-scored.')).toEqual({ label: 'Open the match', url: 'https://perpduel.gg/m/4' });
    expect(linkButton('Claim at https://perpduel.gg/claim.')).toEqual({ label: 'Claim winnings', url: 'https://perpduel.gg/claim' });
    expect(linkButton('https://perpduel.gg/link?code=ABCD2345')).toEqual({ label: 'Link wallet', url: 'https://perpduel.gg/link?code=ABCD2345' });
    expect(linkButton('See https://perpduel.gg/vault')).toEqual({ label: 'Open PerpDuel', url: 'https://perpduel.gg/vault' });
  });

  it('no button without a link or for a host Telegram refuses', () => {
    expect(linkButton('LEAD CHANGE in DUEL #1.')).toBeNull();
    expect(linkButton('http://localhost:5490/m/1')).toBeNull();
    expect(linkButton('http://127.0.0.1:5490/m/1')).toBeNull();
  });
});

describe('hardening', () => {
  it('a changed AGENT_KEY_SECRET gives a clear error and a way out, never a throw', async () => {
    const store = new Store(':memory:');
    const ex = {
      approved: true,
      orders: 0,
      async agentApproved() {
        return true;
      },
      async maxBuilderFee() {
        return 100;
      },
      async universe() {
        return [{ index: 0, name: 'BTC', szDecimals: 5, maxLeverage: 40 }];
      },
      async mids() {
        return { BTC: 60_000 };
      },
      async mid() {
        return 60_000;
      },
      async positions() {
        return [];
      },
      async updateLeverage() {},
      async order() {
        this.orders++;
        return { kind: 'filled', totalSz: 0.001, avgPx: 60_000, oid: 1 };
      },
    };
    const mk = (secret: string) => new TradingService(store, ex as never, { agentKeySecret: secret, builderAddress: null, builderFeeTenthsBps: 0, hlTestnet: true });
    const first = mk('unit-test-secret-not-real-0001');
    const a = first.getOrCreateAgent(ALICE);
    await first.confirm(ALICE);
    const second = mk('unit-test-secret-not-real-0002');
    const r = await second.open(ALICE, { coin: 'BTC', isBuy: true, leverage: 2, marginUsd: 50 });
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).toContain('Set up trading again');
    expect(ex.orders).toBe(0);
    // Setting up again issues a fresh agent that the new secret can read.
    const b = second.getOrCreateAgent(ALICE);
    expect(b.agentAddress).not.toBe(a.agentAddress);
    expect(b.agentApproved).toBe(false);
    expect(second.getOrCreateAgent(ALICE).agentAddress).toBe(b.agentAddress);
  });

  it('link codes match in any case', () => {
    const store = new Store(':memory:');
    store.saveLinkCode('abCD2345', 7);
    expect(store.linkCode('ABCD2345')?.tg_id).toBe(7);
    expect(store.linkCode('abcd2345')?.tg_id).toBe(7);
  });

  it('the sweep defaults off on every network', () => {
    expect(loadConfig({ CHAIN_ID: '31337' }).revenueSweep).toBe(false);
    expect(loadConfig({ CHAIN_ID: '31337', REVENUE_SWEEP: '1' }).revenueSweep).toBe(true);
    expect(loadConfig({ CHAIN_ID: '99801' }).revenueSweep).toBe(false);
    expect(loadConfig({ CHAIN_ID: '999', REVENUE_SWEEP: '0' }).revenueSweep).toBe(false);
    const c = loadConfig({ OPERATOR_USDC_RESERVE: '2.5', SWEEP_MIN_USDC: '10', TOKEN_FEE_SENDERS: '0x00000000000000000000000000000000000FEE01, junk' });
    expect([c.operatorUsdcReserve, c.sweepMinUsdc, c.tokenFeeSenders]).toEqual([2_500_000n, 10_000_000n, ['0x00000000000000000000000000000000000fee01']]);
    expect(() => loadConfig({ SWEEP_MIN_USDC: 'lots' })).toThrow(/SWEEP_MIN_USDC/);
  });
});
