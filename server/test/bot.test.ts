import { ContractFunctionRevertedError } from 'viem';
import { describe, expect, it } from 'vitest';
import { arenaAbi } from '../src/abis.js';
import { Indexer } from '../src/indexer.js';
import { linkMessage } from '../src/link.js';
import { ALICE, BOB, CAROL, log, makeWorld, matchCreated } from './helpers.js';

function linked() {
  const w = makeWorld();
  w.store.linkUser(101, ALICE, 'alice');
  w.store.linkUser(102, BOB, 'bob');
  return w;
}

describe('basics', () => {
  it('ignores non-commands and unknown commands but remembers the user', async () => {
    const w = makeWorld();
    expect(await w.say('gm')).toEqual([]);
    expect(await w.say('/nope')).toEqual([]);
    expect(w.store.user(101)?.username).toBe('alice');
  });

  it('/start shows link status and labels scoring honestly', async () => {
    const w = makeWorld();
    const t = await w.text('/start', { dm: true });
    expect(t).toContain('No wallet linked yet');
    expect(t).toContain('keeper-scored');
    expect(t.toLowerCase()).not.toContain('trustless');
    w.store.linkUser(101, ALICE, 'alice');
    expect(await w.text('/start', { dm: true })).toContain('Wallet linked: 0x7099..79c8');
  });

  it('/help lists the commands and hides trading when it is off', async () => {
    const w = makeWorld();
    const t = await w.text('/help');
    for (const c of ['/duel', '/room', '/tournament', '/clanwar', '/matches', '/board', '/clan', '/clans', '/taunt', '/positions', '/pnl', '/leaderboard', '/feed', '/vault', '/claim', '/link']) {
      expect(t).toContain(c);
    }
    expect(t).not.toContain('/long');
  });

  it('/whoami gives the Telegram id', async () => {
    const w = makeWorld();
    expect(await w.text('/whoami')).toContain('Your Telegram id is 101.');
  });

  it('never uses an em dash', async () => {
    const w = linked();
    const all = [await w.text('/start'), await w.text('/help'), await w.text('/duel @bob 25 10m'), await w.text('/vault')].join('\n');
    expect(all).not.toMatch(/—|–/);
  });
});

describe('/link', () => {
  it('only works in a DM and hands out a one-time code', async () => {
    const w = makeWorld();
    expect(await w.text('/link')).toContain('DM me /link');
    const t = await w.text('/link', { dm: true });
    const code = /link\?code=([A-Z0-9]{8})/.exec(t)?.[1];
    expect(code).toBeTruthy();
    expect(w.store.linkCode(code!)?.tg_id).toBe(101);
    expect(linkMessage(code!)).toBe(`PerpDuel link: ${code}`);
    // Asking again replaces the old code.
    await w.text('/link', { dm: true });
    expect(w.store.linkCode(code!)).toBeUndefined();
  });
});

describe('/duel', () => {
  it('creates a 2 player winner-takes-all match on chain time', async () => {
    const w = linked();
    w.chain.time = 5_000_000;
    const [r] = await w.say('/duel @bob 25 10m');
    expect(w.chain.created).toEqual([
      { kind: 'ffa', stake: 25_000_000n, startTs: 5_000_300, duration: 600, maxPlayers: 2, payoutBps: [10_000] },
    ]);
    expect(r.chatId).toBe(-500);
    expect(r.text).toContain('DUEL #1');
    expect(r.text).toContain('@alice calls out @bob');
    expect(r.text).toContain('https://perpduel.test/m/1');
    expect(r.text).toContain('Keeper-scored');
    expect(w.store.db.prepare('SELECT chat_id, format, created_by FROM matches WHERE id = 1').get()).toEqual({
      chat_id: -500,
      format: 'duel',
      created_by: 101,
    });
  });

  it('rejects bad input without touching the chain', async () => {
    const w = linked();
    for (const t of ['/duel', '/duel bob 25 10m', '/duel @bob', '/duel @bob 0 10m', '/duel @bob 25 10', '/duel @bob 25 30s', '/duel @bob abc 10m', '/duel @bob 25 10m extra']) {
      expect(await w.text(t), t).toContain('Usage: /duel');
    }
    expect(await w.text('/duel @alice 25 10m')).toContain('Drawing on yourself');
    expect(w.chain.created).toEqual([]);
  });

  it('needs a linked wallet and an operator', async () => {
    const w = makeWorld();
    expect(await w.text('/duel @bob 25 10m')).toContain('DM me /link');
    w.store.linkUser(101, ALICE, 'alice');
    w.chain.operator = false;
    expect(await w.text('/duel @bob 25 10m')).toContain('operator wallet is not configured');
    expect(w.chain.created).toEqual([]);
  });

  it('rate limits match creation per user', async () => {
    const w = makeWorld({ cfg: { createCooldownSec: 60 } });
    w.store.linkUser(101, ALICE, 'alice');
    expect(await w.text('/duel @bob 25 10m')).toContain('DUEL #1');
    expect(await w.text('/duel @bob 25 10m')).toContain('One match at a time');
    expect(w.chain.created.length).toBe(1);
  });

  it('turns a contract revert into a readable reply', async () => {
    const w = linked();
    w.chain.failCreate = new ContractFunctionRevertedError({ abi: arenaAbi, functionName: 'createFFA', data: '0x8cd22d19' as never });
    const t = await w.text('/duel @bob 25 10m');
    expect(t).not.toContain('DUEL #');
    expect(t.length).toBeGreaterThan(10);
    w.chain.failCreate = new Error('rpc down');
    expect(await w.text('/duel @bob 25 10m')).toContain('try again');
  });
});

describe('/room and /tournament', () => {
  it('/room defaults to 8 seats and accepts a cap', async () => {
    const w = linked();
    expect(await w.text('/room 10 1h')).toContain('ROOM #1 is open. 8 seats');
    await w.text('/room 10 1h 32');
    expect(w.chain.created.map((c) => c.maxPlayers)).toEqual([8, 32]);
    expect(await w.text('/room 10 1h 33')).toContain('Usage: /room');
    expect(await w.text('/room 10')).toContain('Usage: /room');
    expect(w.chain.created.length).toBe(2);
  });

  it('/tournament top3 pays 60/30/10', async () => {
    const w = linked();
    const t = await w.text('/tournament 20 24h 16 top3');
    expect(w.chain.created[0]).toMatchObject({ maxPlayers: 16, duration: 86_400, payoutBps: [6000, 3000, 1000] });
    expect(t).toContain('60 / 30 / 10');
    await w.text('/tournament 20 7d');
    expect(w.chain.created[1]).toMatchObject({ maxPlayers: 32, payoutBps: [10_000] });
  });

  it('only PerpDuel admins can fund from the vault, and only what it holds', async () => {
    const w = linked();
    expect(await w.text('/tournament 20 24h fund 100', { isAdmin: true })).toContain('Only PerpDuel admins');
    expect(w.chain.created).toEqual([]);
    w.store.linkUser(1, CAROL, 'boss');
    w.chain.vault = { ...w.chain.vault, balance: 50_000_000n };
    expect(await w.text('/tournament 20 24h fund 100', { id: 1 })).toContain('Not enough');
    expect(w.chain.created).toEqual([]);
    const t = await w.text('/tournament 20 24h fund 50', { id: 1 });
    expect(w.chain.funded).toEqual([{ matchId: 1, amount: 50_000_000n }]);
    expect(t).toContain('prize vault adds 50 USDC');
  });
});

describe('clans', () => {
  function withClans() {
    const w = linked();
    w.chain.clanIds.set(ALICE, 1);
    w.chain.clanIds.set(BOB, 2);
    w.chain.clanByName.set('bulls', 1).set('bears', 2);
    w.chain.clanInfos.set(1, { name: 'bulls', leader: ALICE, open: true, members: 1, wins: 2, losses: 1, draws: 0 });
    w.chain.clanInfos.set(2, { name: 'bears', leader: BOB, open: false, members: 1, wins: 0, losses: 3, draws: 0 });
    const ix = new Indexer(w.store, { blockNumber: async () => 0, logs: async () => [], blockTs: async () => 0 }, { deployBlock: 0, range: 10, now: async () => 0 });
    for (const l of [
      log('clans', 'ClanCreated', { clanId: 1n, name: 'bulls', leader: ALICE, open: true }),
      log('clans', 'Joined', { clanId: 1n, member: ALICE }),
      log('clans', 'ClanCreated', { clanId: 2n, name: 'bears', leader: BOB, open: false }),
      log('clans', 'Joined', { clanId: 2n, member: BOB }),
      log('clans', 'ResultRecorded', { clanId: 1n, result: 1 }),
      log('clans', 'ResultRecorded', { clanId: 2n, result: 0 }),
    ]) ix.apply(l, 0, 0);
    return w;
  }

  it('/clanwar pits the caller clan against the named one', async () => {
    const w = withClans();
    const t = await w.text('/clanwar Bears 25 24h 3');
    expect(w.chain.created).toEqual([{ kind: 'team', stake: 25_000_000n, startTs: 1_000_300, duration: 86_400, perSide: 3, clanA: 1, clanB: 2 }]);
    expect(t).toContain('CLAN WAR #1. bulls vs bears');
    expect(await w.text('/clanwar bulls 25 24h')).toContain('your own clan');
    expect(await w.text('/clanwar nobody 25 24h')).toContain('No clan called nobody');
    expect(await w.text('/clanwar bears 25 24h 17')).toContain('Usage: /clanwar');
    expect(w.chain.created.length).toBe(1);
  });

  it('/clanwar tells the other clan in its bound group', async () => {
    const w = withClans();
    await w.text('/clan bind', { id: 102, chatId: -900 });
    const replies = await w.say('/clanwar bears 25 24h');
    expect(replies.map((r) => r.chatId)).toEqual([-500, -900]);
  });

  it('/clan shows the record, and create/join return web links', async () => {
    const w = withClans();
    const t = await w.text('/clan');
    expect(t).toContain('BULLS  2W 1L 0D');
    expect(t).toContain('@alice (leader)');
    expect(await w.text('/clan create wolves')).toContain('https://perpduel.test/clans/new?name=wolves');
    expect(await w.text('/clan create bulls')).toContain('taken');
    expect(await w.text('/clan create no')).toContain('3 to 20 characters');
    expect(await w.text('/clan join bears')).toContain('https://perpduel.test/clans/2');
    expect(await w.text('/clan join ghosts')).toContain('No clan called ghosts');
  });

  it('/clan bind is for the leader, in a group', async () => {
    const w = withClans();
    expect(await w.text('/clan bind', { dm: true })).toContain('inside the group');
    w.chain.clanIds.set(CAROL, 1);
    w.store.linkUser(103, CAROL, 'carol');
    expect(await w.text('/clan bind', { id: 103 })).toContain('Only the clan leader');
    expect(await w.text('/clan bind')).toContain('home turf for bulls');
    expect(w.store.clan(1)?.chat_id).toBe(-500);
  });

  it('/taunt lands in the other clan group', async () => {
    const w = withClans();
    expect(await w.text('/taunt bears you trade like my grandma')).toContain('no home group');
    await w.text('/clan bind', { id: 102, chatId: -900 });
    const replies = await w.say('/taunt bears   you trade   like my grandma');
    expect(replies[0]).toEqual({ chatId: -900, text: 'Incoming from @alice of bulls:\n"you trade like my grandma"' });
    expect(replies[1].chatId).toBe(-500);
    expect(await w.text('/taunt bears')).toContain('Usage: /taunt');
  });

  it('/clans ranks by wins and by weekly PnL', async () => {
    const w = withClans();
    w.hl.set(ALICE, { accountValue: 1000 });
    w.hl.set(ALICE, { accountValue: 900 });
    w.hl.set(BOB, { accountValue: 1000 });
    w.hl.set(BOB, { accountValue: 1200 });
    const t = await w.text('/clans');
    expect(t).toContain('1. bulls  1W 0L 0D');
    expect(t).toContain('1. bears  +20.00%');
    expect(t).toContain('2. bulls  -10.00%');
    expect(await makeWorld().text('/clans')).toContain('No clans yet');
  });
});

describe('boards and matches', () => {
  it('/matches and /board follow a match from open to live', async () => {
    const w = linked();
    expect(await w.text('/matches')).toContain('No matches yet');
    await w.text('/duel @bob 25 10m');
    const ix = new Indexer(w.store, { blockNumber: async () => 0, logs: async () => [], blockTs: async () => 0 }, { deployBlock: 0, range: 10, now: async () => 0 });
    ix.apply(matchCreated(1), 0, 0);
    ix.apply(log('arena', 'Joined', { matchId: 1n, player: ALICE, side: 1 }), 0, 0);
    ix.apply(log('arena', 'Joined', { matchId: 1n, player: BOB, side: 1 }), 0, 0);
    expect(await w.text('/matches')).toContain('DUEL #1: 25 USDC stake, 2/2 in, starts in 5m');
    expect(await w.text('/board')).toContain('DUEL #1 | starts in 5m');

    w.store.setPlayer(1, ALICE, { e0: 1000, e0_ms: 0 });
    w.store.setPlayer(1, BOB, { e0: 2000, e0_ms: 0 });
    w.hl.set(ALICE, { accountValue: 1050 });
    w.hl.set(BOB, { accountValue: 2300 });
    w.chain.time = 1_000_400;
    w.boards.invalidate();
    const t = await w.text('/board 1');
    expect(t).toContain('DUEL #1 | 8m 20s left');
    expect(t.indexOf('1. @bob +15.00%')).toBeGreaterThan(0);
    expect(t.indexOf('2. @alice +5.00%')).toBeGreaterThan(t.indexOf('1. @bob'));
    expect(await w.text('/matches')).toContain('LIVE');
    expect(await w.text('/board 77')).toContain('no match #77');
    expect(await w.text('/board x')).toContain('Usage: /board');
  });
});

describe('stats, feed, vault, claim', () => {
  it('/positions and /pnl read Hyperliquid for the caller or a mention', async () => {
    const w = linked();
    w.hl.set(BOB, { accountValue: 1000 });
    w.hl.set(BOB, { accountValue: 1100, positions: [{ coin: 'eth', szi: -2, entryPx: 3000, leverage: 10, unrealizedPnl: 40 }] });
    const t = await w.text('/positions @bob');
    expect(t).toContain("@bob's book. Account value $1,100");
    expect(t).toContain('ETH SHORT 10x  $6,000 at 3000');
    expect(await w.text('/positions')).toContain('Flat');
    expect(await w.text('/pnl @bob 30d')).toBe('@bob over 30d: +10.00% ($100.00)');
    expect(await w.text('/pnl 9d')).toContain('Usage: /pnl');
    expect(await w.text('/positions @ghost')).toContain('has not linked a wallet');
    expect(await w.text('/pnl', { id: 555 })).toContain('DM me /link');
  });

  it('/leaderboard ranks linked members who have spoken in the group', async () => {
    const w = linked();
    w.store.linkUser(103, CAROL, 'carol'); // linked, but never seen in this group
    for (const [a, v] of [[ALICE, 1100], [BOB, 1300], [CAROL, 5000]] as const) {
      w.hl.set(a, { accountValue: 1000 });
      w.hl.set(a, { accountValue: v });
    }
    await w.say('gm', { id: 102 });
    const t = await w.text('/leaderboard 1d');
    expect(t).toBe('LEADERBOARD, 1d\n1. @bob  +30.00%\n2. @alice  +10.00%');
    expect(await w.text('/leaderboard 2d')).toContain('Usage');
    expect(await w.text('/leaderboard', { dm: true })).toContain('in a group');
  });

  it('/feed is for group admins', async () => {
    const w = linked();
    expect(await w.text('/feed on')).toContain('Only group admins');
    expect(w.store.feedOn(-500)).toBe(false);
    expect(await w.text('/feed on', { isAdmin: true })).toContain('ON');
    expect(w.store.feedOn(-500)).toBe(true);
    expect(await w.text('/feed')).toContain('It is on right now');
    expect(await w.text('/feed off', { id: 1 })).toContain('OFF');
    expect(await w.text('/feed on', { dm: true, isAdmin: true })).toContain('group thing');
  });

  it('/vault shows the totals and gates deposits', async () => {
    const w = linked();
    w.chain.vault = { balance: 1_234_500_000n, totalDeposited: 1_000_000_000n, totalFromFees: 300_000_000n, totalFunded: 65_500_000n };
    const t = await w.text('/vault');
    expect(t).toContain('Balance: 1,234.5 USDC');
    expect(t).toContain('In from match fees: 300 USDC');
    expect(t).toContain('Out to prize pools: 65.5 USDC');
    expect(await w.text('/vault deposit 500 bot')).toContain('Only PerpDuel admins');
    expect(await w.text('/vault deposit 500 bot', { id: 1 })).toContain('Deposited 500 USDC');
    expect(w.chain.deposits).toEqual([{ amount: 500_000_000n, source: 'bot' }]);
  });

  it('/claim shows the claimable balance and the claim link', async () => {
    const w = linked();
    expect(await w.text('/claim')).toContain('Nothing to claim');
    w.chain.claimables.set(ALICE, 48_750_000n);
    expect(await w.text('/claim')).toBe('You have 48.75 USDC waiting.\nClaim it: https://perpduel.test/claim');
    expect(await w.text('/claim', { id: 555 })).toContain('DM me /link');
  });
});

describe('trading commands', () => {
  it('are off by default', async () => {
    const w = linked();
    for (const c of ['/long BTC 10 50', '/short BTC 10 50', '/close BTC']) expect(await w.text(c)).toBe('In-bot trading is switched off.');
  });

  it('parse, then hand off to the trader', async () => {
    const calls: unknown[] = [];
    const trader = {
      open: async (address: string, p: object) => (calls.push({ address, ...p }), { ok: true, text: 'Long BTC 10x filled: 0.01 at 60000.' }),
      close: async (address: string, p: object) => (calls.push({ address, ...p }), { ok: false, text: 'Trading is not set up for your wallet yet.', needsSetup: true }),
    };
    const w = makeWorld({ cfg: { tradingEnabled: true }, trader });
    expect(await w.text('/long BTC 10 50')).toContain('DM me /link');
    w.store.linkUser(101, ALICE, 'alice');
    expect(await w.text('/long BTC 10 50')).toBe('Long BTC 10x filled: 0.01 at 60000.');
    await w.text('/short eth 3x 20');
    expect(await w.text('/short eth 3x')).toContain('Usage: /short');
    expect(await w.text('/close BTC 50')).toContain('https://perpduel.test/trade-setup');
    expect(calls).toEqual([
      { address: ALICE, coin: 'BTC', leverage: 10, marginUsd: 50, isBuy: true },
      { address: ALICE, coin: 'eth', leverage: 3, marginUsd: 20, isBuy: false },
      { address: ALICE, coin: 'BTC', pct: 50 },
    ]);
    expect(await w.text('/help')).toContain('/long');
  });
});
