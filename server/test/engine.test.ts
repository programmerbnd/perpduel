import { privateKeyToAccount } from 'viem/accounts';
import { describe, expect, it } from 'vitest';
import { Announcer, OutboxPump } from '../src/announcer.js';
import { TradeFeed, diffPositions } from '../src/feed.js';
import type { Position } from '../src/hl/types.js';
import { Indexer } from '../src/indexer.js';
import { LinkError, completeLink, createLinkCode, linkMessage } from '../src/link.js';
import { Scorer } from '../src/scorer.js';
import type { DecodedLog } from '../src/chain.js';
import { ALICE, BOB, CAROL, log, makeWorld, matchCreated } from './helpers.js';

function world() {
  const w = makeWorld();
  w.store.linkUser(101, ALICE, 'alice');
  w.store.linkUser(102, BOB, 'bob');
  const feed: DecodedLog[][] = [];
  let head = 0;
  const source = {
    blockNumber: async () => head,
    logs: async (from: number, to: number) => feed.flat().filter((l) => l.blockNumber >= from && l.blockNumber <= to),
    blockTs: async (n: number) => 1_000_000 + n,
  };
  const announcer = new Announcer(w.store, w.boards, w.chain, { webUrl: 'https://perpduel.test' }, () => {}, w.game);
  const indexer = new Indexer(w.store, source, { deployBlock: 1, range: 3, now: () => w.chain.now() }, { joined: (id, a, now) => announcer.joined(id, a, now) });
  const scorer = new Scorer(w.store, w.chain, w.hl, { minEquityUsd: 10 });
  const push = (block: number, ...logs: DecodedLog[]) => {
    feed.push(logs.map((l) => ({ ...l, blockNumber: block })));
    head = Math.max(head, block);
  };
  const outbox = (chat = -500) => w.store.recentOutbox(chat).reverse().map((r) => r.text);
  return { ...w, announcer, indexer, scorer, push, outbox, setHead: (n: number) => (head = n) };
}

/** A duel created by the bot in chat -500 with both players joined. */
async function duel(w: ReturnType<typeof world>) {
  w.store.setMatchOrigin(1, -500, 'duel', 101);
  w.push(2, matchCreated(1));
  w.push(3, log('arena', 'Joined', { matchId: 1n, player: ALICE, side: 1 }));
  w.push(4, log('arena', 'Joined', { matchId: 1n, player: BOB, side: 1 }));
  w.chain.players.set(1, [
    { address: ALICE, side: 1 },
    { address: BOB, side: 1 },
  ]);
  w.hl.set(ALICE, { accountValue: 1000 });
  w.hl.set(BOB, { accountValue: 1000 });
  await w.indexer.tick();
}

describe('indexer', () => {
  it('mirrors logs, announces joins and resumes from its cursor', async () => {
    const w = world();
    await duel(w);
    expect(w.indexer.cursor()).toBe(4);
    expect(w.store.match(1)).toMatchObject({ stake: '25000000', max_players: 2, chat_id: -500, format: 'duel', state: 'open' });
    expect(w.store.players(1).map((p) => p.address)).toEqual([ALICE, BOB]);
    expect(w.outbox()).toEqual([
      '@alice steps into the street for DUEL #1. 1/2 seats taken.\nhttps://perpduel.test/m/1',
      '@bob steps into the street for DUEL #1. 2/2 seats taken. No seats left.\nhttps://perpduel.test/m/1',
    ]);
    // Nothing new: a second pass applies nothing and announces nothing.
    expect(await w.indexer.tick()).toBe(0);
    expect(w.outbox().length).toBe(2);
    w.push(6, log('arena', 'Left', { matchId: 1n, player: BOB }), log('arena', 'Sponsored', { matchId: 1n, sponsor: CAROL, amount: 5_000_000n }));
    expect(await w.indexer.tick()).toBe(2);
    expect(w.store.playerCount(1)).toBe(1);
    expect(w.store.match(1)?.bonus).toBe('5000000');
  });

  it('tracks clans and vault events', async () => {
    const w = world();
    w.push(
      2,
      log('clans', 'ClanCreated', { clanId: 1n, name: 'bulls', leader: ALICE, open: false }),
      log('clans', 'Joined', { clanId: 1n, member: ALICE }),
      log('clans', 'Joined', { clanId: 1n, member: BOB }),
      log('clans', 'LeaderChanged', { clanId: 1n, leader: BOB }),
      log('clans', 'OpenSet', { clanId: 1n, open: true }),
      log('clans', 'Left', { clanId: 1n, member: ALICE }),
      log('clans', 'ResultRecorded', { clanId: 1n, result: 2 }),
      log('vault', 'Deposited', { from: CAROL, amount: 9_000_000n, source: 'bot' }),
      log('vault', 'FeesCollected', { amount: 750_000n }),
      log('vault', 'Funded', { matchId: 4n, amount: 2_000_000n }),
    );
    await w.indexer.tick();
    expect(w.store.clan(1)).toMatchObject({ name: 'bulls', leader: BOB, open: 1, members: 1, wins: 0, losses: 0, draws: 1 });
    expect(w.store.clanOfAddress(ALICE)).toBeUndefined();
    expect(w.store.vaultEvents().map((e) => [e.kind, e.amount, e.match_id, e.source, e.ts])).toEqual([
      ['funded', '2000000', 4, null, 1_000_002],
      ['fees', '750000', null, null, 1_000_002],
      ['deposited', '9000000', null, 'bot', 1_000_002],
    ]);
  });
});

describe('scorer', () => {
  it('snapshots at start, posts after end, settles after liveness, all on chain time', async () => {
    const w = world();
    await duel(w);

    w.chain.time = 1_000_299;
    await w.scorer.tick();
    expect(w.store.match(1)?.snap_done).toBe(0);

    w.chain.time = 1_000_305;
    await w.scorer.tick();
    expect(w.store.match(1)?.snap_done).toBe(1);
    expect(w.store.players(1).map((p) => [p.e0, p.late_snapshot])).toEqual([[1000, 0], [1000, 0]]);

    // Equity moves after the snapshot do not rewrite E0.
    w.hl.set(ALICE, { accountValue: 1100 });
    w.hl.set(BOB, { accountValue: 950, netFlow: 100 });
    await w.scorer.tick();
    expect(w.store.player(1, ALICE)?.e0).toBe(1000);
    expect(w.chain.posted).toEqual([]);

    w.chain.time = 1_000_901;
    await w.scorer.tick();
    expect(w.chain.posted).toEqual([{ accounts: [ALICE, BOB], startTs: 1_000_300, endTs: 1_000_900, pnlBps: [1000, -1364] }]);
    expect(w.store.match(1)).toMatchObject({ posted: 1, posted_at: 1_000_901, settle_sent: 0 });

    // Inside the veto window: no settle, no second post.
    w.chain.time = 1_000_901 + 119;
    await w.scorer.tick();
    expect(w.chain.settled).toEqual([]);
    expect(w.chain.posted.length).toBe(1);

    w.chain.time = 1_000_901 + 120;
    await w.scorer.tick();
    expect(w.chain.settled).toEqual([1]);
    await w.scorer.tick();
    expect(w.chain.settled).toEqual([1]);
  });

  it('survives a restart between posting and the database write', async () => {
    const w = world();
    await duel(w);
    w.chain.time = 1_000_301;
    await w.scorer.tick();
    w.hl.set(ALICE, { accountValue: 1200 });
    // Pretend a previous process already posted Alice's score, then died.
    w.chain.scores.set(`${ALICE}:1000300:1000900`, 777);
    w.chain.time = 1_000_905;
    await new Scorer(w.store, w.chain, w.hl, { minEquityUsd: 10 }).tick();
    expect(w.chain.posted).toEqual([{ accounts: [BOB], startTs: 1_000_300, endTs: 1_000_900, pnlBps: [0] }]);
    expect(w.store.player(1, ALICE)?.pnl_bps).toBe(777);
  });

  it('flags a late snapshot and scores 0 with no equity', async () => {
    const w = world();
    await duel(w);
    w.hl.set(BOB, { accountValue: 3 });
    w.chain.time = 1_000_400;
    await w.scorer.tick();
    expect(w.store.players(1).map((p) => p.late_snapshot)).toEqual([1, 1]);
    w.hl.set(BOB, { accountValue: 300 });
    w.chain.time = 1_000_900;
    await w.scorer.tick();
    expect(w.chain.posted[0].pnlBps).toEqual([0, 0]);
    expect(w.store.player(1, BOB)?.no_equity).toBe(1);
    expect(w.store.player(1, ALICE)?.no_equity).toBe(0);
  });

  it('voids an underfilled match through settle, without posting', async () => {
    const w = world();
    await duel(w);
    w.chain.players.set(1, [{ address: ALICE, side: 1 }]);
    w.chain.time = 1_000_950;
    await w.scorer.tick();
    expect(w.chain.posted).toEqual([]);
    expect(w.chain.settled).toEqual([1]);
    expect(w.store.match(1)?.settle_sent).toBe(1);
  });

  it('posts again after a veto and falls back to voidStale after a day', async () => {
    const w = world();
    await duel(w);
    w.chain.time = 1_000_301;
    await w.scorer.tick();
    w.chain.time = 1_000_900;
    await w.scorer.tick();
    w.chain.settleReason = 'ScoresNotFinal';
    w.chain.scores.delete(`${BOB}:1000300:1000900`); // guardian veto
    w.chain.time = 1_000_900 + 120 + 61;
    await w.scorer.tick();
    expect(w.store.match(1)?.posted).toBe(0);
    await w.scorer.tick();
    expect(w.chain.posted[1].accounts).toEqual([BOB]);
    expect(w.chain.voided).toEqual([]);

    w.chain.time = 1_000_900 + 86_400 + 500;
    await w.scorer.tick();
    expect(w.chain.voided).toEqual([1]);
    expect(w.store.match(1)?.settle_sent).toBe(1);
  });

  it('does nothing without an operator key', async () => {
    const w = world();
    await duel(w);
    w.chain.operator = false;
    w.chain.time = 1_002_000;
    await w.scorer.tick();
    expect(w.store.match(1)?.snap_done).toBe(0);
  });
});

describe('announcer', () => {
  it('rings the bell with the tale of the tape and posts the final result once', async () => {
    const w = world();
    await duel(w);
    w.chain.time = 1_000_302;
    await w.scorer.tick();
    await w.announcer.tick();
    await w.announcer.tick();
    expect(w.outbox().filter((t) => t.startsWith('HIGH NOON. DUEL #1 is live. 10m on the clock, 50 USDC in the pot.\n@alice vs @bob')).length).toBe(1);

    expect(w.outbox()[2]).toContain('THE DRAW\n@alice: Unranked, 0W 0L\n@bob: Unranked, 0W 0L\nHead to head: first meeting.');
    // The announcer itself posts nothing between the bell and the result. Live moments are the tracker's job.
    w.hl.set(ALICE, { accountValue: 1100 });
    w.chain.time += 120;
    w.boards.invalidate();
    await w.announcer.tick();
    expect(w.outbox().length).toBe(3);

    w.chain.time = 1_000_900;
    await w.scorer.tick();
    w.push(
      9,
      log('arena', 'Credited', { matchId: 1n, player: ALICE, amount: 48_750_000n }),
      log('arena', 'Credited', { matchId: 1n, player: CAROL, amount: 1_250_000n }),
      log('arena', 'Settled', { matchId: 1n, ranked: [ALICE, BOB], pnlBps: [1000n, 0n], prize: 48_750_000n, fee: 1_250_000n }),
    );
    await w.indexer.tick();
    await w.announcer.finals();
    expect(w.outbox().filter((t) => t.startsWith('LAST SHOT')).length).toBe(0); // waits for the rating update
    await w.game.applyPending(w.chain.time);
    await w.announcer.finals();
    await w.announcer.finals();
    const finals = w.outbox().filter((t) => t.startsWith('LAST SHOT'));
    expect(finals.length).toBe(1);
    expect(finals[0]).toContain('Ratings: @alice 1000 to 1020 (+20), @bob 1000 to 980 (-20)');
    expect(finals[0]).toContain('New badges: @alice earns First Blood.');
    expect(finals[0]).toContain('@alice is the first Sheriff of this group and wears the Star.');
    expect(finals[0]).toContain('/rematch');
    expect(w.store.matchEvents(1).map((e) => e.kind).sort()).toEqual(['belt', 'join', 'join', 'result', 'start']);
    expect(finals[0]).toContain('1. @alice +10.00% takes 48.75 USDC\n2. @bob 0.00%\n');
    expect(finals[0]).toContain('Keeper-scored');
    expect(w.store.match(1)).toMatchObject({ state: 'settled', prize: '48750000', fee: '1250000', settled_ts: 1_000_009 });
    expect(w.store.players(1).map((p) => p.rank)).toEqual([1, 2]);
  });

  it('sends clan war results to both bound groups and reports a void', async () => {
    const w = world();
    w.push(
      2,
      log('clans', 'ClanCreated', { clanId: 1n, name: 'bulls', leader: ALICE, open: true }),
      log('clans', 'ClanCreated', { clanId: 2n, name: 'bears', leader: BOB, open: true }),
      matchCreated(1, { mode: 1, clanA: 1n, clanB: 2n, maxPlayers: 5, payoutBps: [] }),
      log('arena', 'Joined', { matchId: 1n, player: ALICE, side: 1 }),
      log('arena', 'Joined', { matchId: 1n, player: BOB, side: 2 }),
      log('arena', 'Credited', { matchId: 1n, player: BOB, amount: 48_750_000n }),
      log('arena', 'TeamSettled', { matchId: 1n, winningSide: 2, avgA: -120n, avgB: 340n, prize: 48_750_000n, fee: 1_250_000n }),
      matchCreated(2),
      log('arena', 'Voided', { matchId: 2n, reason: 'not enough players' }),
    );
    w.store.setMatchOrigin(2, -500, 'room', 101);
    await w.indexer.tick();
    w.store.bindClanChat(1, -701);
    w.store.bindClanChat(2, -702);
    await w.game.applyPending(w.chain.time);
    await w.announcer.finals();
    const a = w.outbox(-701);
    expect(a).toEqual(w.outbox(-702));
    expect(a[0]).toContain('WAR OVER. CLAN WAR #1 goes to bears.\nbears +3.40% avg, bulls -1.20% avg.\nWinners split 48.75 USDC.');
    expect(w.outbox(-500)[0]).toContain('ROOM #2 is off: not enough players.');
    expect(w.store.match(1)).toMatchObject({ state: 'settled', winning_side: 2, draw: 0 });
  });

  it('pump delivers each post once and retries failures', async () => {
    const w = world();
    w.store.enqueue(-1, 'one');
    w.store.enqueue(-1, 'two');
    const sent: string[] = [];
    let fail = true;
    const pump = new OutboxPump(w.store, {
      send: async (_c, t) => {
        if (t === 'two' && fail) throw new Error('telegram down');
        sent.push(t);
      },
    });
    await pump.tick();
    fail = false;
    await pump.tick();
    await pump.tick();
    expect(sent).toEqual(['one', 'two']);
  });
});

describe('trade feed', () => {
  const pos = (coin: string, szi: number, entryPx = 100): Position => ({ coin, szi, entryPx, positionValue: Math.abs(szi) * entryPx, unrealizedPnl: 0, leverage: 5, liquidationPx: null });

  it('diffs opens, closes, flips and liquidations', () => {
    const prev = [{ coin: 'BTC', szi: 1, entryPx: 100 }, { coin: 'ETH', szi: -2, entryPx: 50 }, { coin: 'SOL', szi: 3, entryPx: 10 }];
    const events = diffPositions(prev, [pos('BTC', 2), pos('ETH', 4, 55), pos('DOGE', -9, 1)], new Set(['SOL']));
    expect(events.map((e) => `${e.type}:${e.coin}:${e.side}`)).toEqual(['close:ETH:short', 'liquidation:SOL:long', 'open:ETH:long', 'open:DOGE:short']);
    expect(diffPositions(prev, prev.map((p) => pos(p.coin, p.szi)))).toEqual([]);
  });

  it('posts to groups with the feed on, after a silent baseline', async () => {
    const w = world();
    await w.say('gm', { id: 101 });
    await w.say('gm', { id: 102, chatId: -600 });
    w.store.setFeed(-500, true);
    const feed = new TradeFeed(w.store, w.hl);
    w.hl.set(ALICE, { accountValue: 1000, positions: [{ coin: 'BTC', szi: 0.5, entryPx: 60_000, leverage: 10 }] });
    w.hl.set(BOB, { accountValue: 1000, positions: [{ coin: 'ETH', szi: 1, entryPx: 3000 }] });
    await feed.tick();
    expect(w.outbox()).toEqual([]);

    w.hl.set(ALICE, { positions: [{ coin: 'SOL', szi: -10, entryPx: 150, leverage: 3 }], liquidated: ['BTC'] });
    w.hl.set(BOB, { positions: [] }); // bob's group has the feed off
    await feed.tick();
    await feed.tick();
    expect(w.outbox()).toEqual([
      'LIQUIDATED. @alice just lost the BTC long ($30,000). Pour one out.',
      '@alice opens a SOL short 3x, $1,500 at 150.',
    ]);
    expect(w.outbox(-600)).toEqual([]);
  });
});

describe('linking', () => {
  const acct = privateKeyToAccount(('0x' + '11'.repeat(32)) as `0x${string}`);

  it('binds the signer and burns the code', async () => {
    const w = makeWorld();
    w.store.seeUser(101, 'alice');
    const code = createLinkCode(w.store, 101);
    const signature = await acct.signMessage({ message: linkMessage(code) });
    const r = await completeLink(w.store, { code: code.toLowerCase(), address: acct.address, signature });
    expect(r).toEqual({ tgId: 101, username: 'alice', address: acct.address.toLowerCase() });
    expect(w.store.user(101)?.address).toBe(acct.address.toLowerCase());
    await expect(completeLink(w.store, { code, address: acct.address, signature })).rejects.toMatchObject({ status: 404 });
  });

  it('rejects a signature from another wallet, an expired code and junk', async () => {
    const w = makeWorld();
    const code = createLinkCode(w.store, 101);
    const signature = await acct.signMessage({ message: linkMessage(code) });
    await expect(completeLink(w.store, { code, address: ALICE, signature })).rejects.toMatchObject({ status: 401 });
    await expect(completeLink(w.store, { code, address: acct.address, signature: await acct.signMessage({ message: 'PerpDuel link: OTHER' }) })).rejects.toBeInstanceOf(LinkError);
    await expect(completeLink(w.store, { code, address: 'nope', signature })).rejects.toMatchObject({ status: 400 });
    await expect(completeLink(w.store, { code, address: acct.address, signature }, undefined, Date.now() + 16 * 60_000)).rejects.toMatchObject({ status: 410 });
    expect(w.store.user(101)?.address ?? null).toBeNull();
  });

  it('one address per user and one user per address', async () => {
    const w = makeWorld();
    w.store.linkUser(101, ALICE, 'alice');
    w.store.linkUser(101, BOB, 'alice');
    expect(w.store.userByAddress(ALICE)).toBeUndefined();
    w.store.linkUser(102, BOB, 'bob');
    expect(w.store.user(101)?.address).toBeNull();
    expect(w.store.userByAddress(BOB)?.tg_id).toBe(102);
  });
});
