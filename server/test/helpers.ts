import { Boards } from '../src/boards.js';
import { Bot, type BotConfig } from '../src/bot/core.js';
import type { ChainClan, ChainLayer, ChainMatch, DecodedLog, TxOutcome, VaultStats } from '../src/chain.js';
import { Store } from '../src/db.js';
import { Game } from '../src/game/service.js';
import { MockHl } from '../src/hl/mock.js';
import { Stats } from '../src/stats.js';
import type { Trader } from '../src/trading/service.js';

export const ALICE = '0x70997970c51812dc3a010c7d01b50e0d17dc79c8';
export const BOB = '0x3c44cdddb6a900fa2b585dd299e03d12fa4293bc';
export const CAROL = '0x90f79bf6eb2c4f870365e785982e1f101e93b906';
export const OPERATOR = '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266';

/** In-memory stand-in for the chain. Records every operator write. */
export class FakeChain implements ChainLayer {
  time = 1_000_000;
  operator = true;
  nextId = 1;
  created: Record<string, unknown>[] = [];
  funded: { matchId: number; amount: bigint }[] = [];
  deposits: { amount: bigint; source: string }[] = [];
  posted: { accounts: string[]; startTs: number; endTs: number; pnlBps: number[] }[] = [];
  settled: number[] = [];
  voided: number[] = [];
  claimables = new Map<string, bigint>();
  clanIds = new Map<string, number>();
  clanByName = new Map<string, number>();
  clanInfos = new Map<number, ChainClan>();
  players = new Map<number, { address: string; side: number }[]>();
  scores = new Map<string, number>();
  vault: VaultStats = { balance: 750_000n, totalDeposited: 0n, totalFromFees: 0n, totalFunded: 0n };
  livenessSec = 120;
  settleReason: string | null = null;
  failCreate: Error | null = null;

  async now() {
    return this.time;
  }
  hasOperator() {
    return this.operator;
  }
  async createFFA(p: { stake: bigint; startTs: number; duration: number; maxPlayers: number; payoutBps: number[] }) {
    if (this.failCreate) throw this.failCreate;
    this.created.push({ kind: 'ffa', ...p });
    return { matchId: this.nextId++, txHash: '0xcreate' };
  }
  async createClanWar(p: { stake: bigint; startTs: number; duration: number; perSide: number; clanA: number; clanB: number }) {
    this.created.push({ kind: 'team', ...p });
    return { matchId: this.nextId++, txHash: '0xcreate' };
  }
  async fundFromVault(matchId: number, amount: bigint) {
    this.funded.push({ matchId, amount });
    this.vault = { ...this.vault, balance: this.vault.balance - amount, totalFunded: this.vault.totalFunded + amount };
    return '0xfund';
  }
  async vaultDeposit(amount: bigint, source: string) {
    if (this.failDeposit) throw this.failDeposit;
    this.deposits.push({ amount, source });
    this.operatorUsdc -= amount;
    this.vault = { ...this.vault, balance: this.vault.balance + amount, totalDeposited: this.vault.totalDeposited + amount };
    return `0xdeposit${this.deposits.length}`;
  }
  async claimable(address: string) {
    return this.claimables.get(address.toLowerCase()) ?? 0n;
  }
  async vaultStats() {
    return this.vault;
  }
  async fees() {
    return { feeBps: 250, prizeShareBps: 6000 };
  }
  async clanOf(address: string) {
    return this.clanIds.get(address.toLowerCase()) ?? 0;
  }
  async clanIdByName(name: string) {
    return this.clanByName.get(name) ?? 0;
  }
  async clanInfo(id: number) {
    return this.clanInfos.get(id) ?? null;
  }
  async getMatch(_id: number): Promise<ChainMatch> {
    throw new Error('not used');
  }
  async playersOf(id: number) {
    return this.players.get(id) ?? [];
  }
  async liveness() {
    return this.livenessSec;
  }
  async postedScore(account: string, startTs: number, endTs: number) {
    return this.scores.get(`${account}:${startTs}:${endTs}`) ?? null;
  }
  async postScores(accounts: string[], startTs: number, endTs: number, pnlBps: number[]) {
    this.posted.push({ accounts, startTs, endTs, pnlBps });
    accounts.forEach((a, i) => this.scores.set(`${a}:${startTs}:${endTs}`, pnlBps[i]));
    return { txHash: '0xpost', blockTs: this.time };
  }
  async settle(id: number): Promise<TxOutcome> {
    if (this.settleReason) return { ok: false, reason: this.settleReason };
    this.settled.push(id);
    return { ok: true, txHash: '0xsettle', blockTs: this.time };
  }
  async voidStale(id: number): Promise<TxOutcome> {
    this.voided.push(id);
    return { ok: true, txHash: '0xvoid', blockTs: this.time };
  }
  block = 100;
  claimableFees = 0n;
  collected = 0;
  operatorUsdc = 0n;
  vaultOperator = true;
  inflows: { from: string; amount: bigint; block: number }[] = [];
  failDeposit: Error | null = null;
  operatorAddress() {
    return this.operator ? OPERATOR : null;
  }
  async blockNumber() {
    return this.block;
  }
  async vaultClaimable() {
    return this.claimableFees;
  }
  async vaultCollect() {
    this.vault = { ...this.vault, totalFromFees: this.vault.totalFromFees + this.claimableFees };
    this.claimableFees = 0n;
    this.collected++;
    return '0xcollect';
  }
  async usdcBalance(_address: string) {
    return this.operatorUsdc;
  }
  async isVaultOperator(_address: string) {
    return this.vaultOperator;
  }
  async usdcInflows(_to: string, fromBlock: number, toBlock: number) {
    return this.inflows.filter((l) => l.block >= fromBlock && l.block <= toBlock).map((l) => ({ from: l.from.toLowerCase(), amount: l.amount }));
  }
}

export const BOT_CFG: BotConfig = {
  webUrl: 'https://perpduel.test',
  startDelaySec: 300,
  adminTgIds: [1],
  createCooldownSec: 0,
  tradingEnabled: false,
};

export function makeWorld(opts: { cfg?: Partial<BotConfig>; trader?: Trader | null } = {}) {
  const store = new Store(':memory:');
  const chain = new FakeChain();
  const hl = new MockHl();
  const boards = new Boards(store, hl, chain, 10);
  const stats = new Stats(hl);
  const cfg = { ...BOT_CFG, ...opts.cfg };
  const logs: string[] = [];
  const game = new Game(store, { minRatedEquityUsd: 100, mockHl: true }, hl, (m) => logs.push(m));
  const bot = new Bot({ store, chain, hl, boards, stats, game, cfg, trader: opts.trader ?? null, log: (m) => logs.push(m) });
  const say = async (text: string, o: { id?: number; username?: string; chatId?: number; dm?: boolean; isAdmin?: boolean } = {}) => {
    const id = o.id ?? 101;
    const replies = await bot.handle({
      chatId: o.chatId ?? (o.dm ? id : -500),
      chatType: o.dm ? 'private' : 'group',
      from: { id, username: o.username ?? (id === 101 ? 'alice' : id === 102 ? 'bob' : `u${id}`) },
      text,
      isAdmin: o.isAdmin,
      chatTitle: o.dm ? undefined : 'The Gym',
    });
    return replies;
  };
  const text = async (...a: Parameters<typeof say>) => (await say(...a)).map((r) => r.text).join('\n---\n');
  return { store, chain, hl, boards, stats, game, bot, say, text, logs, cfg };
}

let logIndex = 0;
export function log(contract: DecodedLog['contract'], eventName: string, args: Record<string, unknown>, blockNumber = 10): DecodedLog {
  return { contract, eventName, args, blockNumber, logIndex: logIndex++, txHash: `0xtx${blockNumber}` };
}

export function matchCreated(id: number, o: Partial<Record<string, unknown>> = {}): DecodedLog {
  return log('arena', 'MatchCreated', {
    matchId: BigInt(id),
    creator: OPERATOR,
    mode: 0,
    stake: 25_000_000n,
    startTs: 1_000_300n,
    endTs: 1_000_900n,
    maxPlayers: 2,
    clanA: 0n,
    clanB: 0n,
    payoutBps: [10_000],
    ...o,
  });
}
