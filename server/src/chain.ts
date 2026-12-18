import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  http,
  keccak256,
  parseAbiItem,
  parseEventLogs,
  toBytes,
  type Abi,
  type Account,
  type PublicClient,
  type WalletClient,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { arenaAbi, clansAbi, prizeVaultAbi, scoreSourceAbi, usdcAbi } from './abis.js';
import { chainFor } from './chains.js';
import type { Config, Deployment } from './config.js';
import { SerialQueue } from './util/queue.js';

export interface ChainMatch {
  creator: string;
  mode: number;
  state: number; // 0 open, 1 settled, 2 voided
  maxPlayers: number;
  startTs: number;
  endTs: number;
  stake: bigint;
  feeBps: number;
  clanA: number;
  clanB: number;
  payoutBps: number[];
}

export interface ChainClan {
  name: string;
  leader: string;
  open: boolean;
  members: number;
  wins: number;
  losses: number;
  draws: number;
}

export interface VaultStats {
  balance: bigint;
  totalDeposited: bigint;
  totalFromFees: bigint;
  totalFunded: bigint;
}

export type TxOutcome = { ok: true; txHash: string; blockTs: number } | { ok: false; reason: string };

/** Everything the bot, scorer and API need from the chain. Faked in tests. */
export interface ChainLayer {
  /** Chain time in unix seconds. The only clock used for match timing. */
  now(): Promise<number>;
  hasOperator(): boolean;
  createFFA(p: { stake: bigint; startTs: number; duration: number; maxPlayers: number; payoutBps: number[] }): Promise<{
    matchId: number;
    txHash: string;
  }>;
  createClanWar(p: { stake: bigint; startTs: number; duration: number; perSide: number; clanA: number; clanB: number }): Promise<{
    matchId: number;
    txHash: string;
  }>;
  fundFromVault(matchId: number, amount: bigint): Promise<string>;
  vaultDeposit(amount: bigint, source: string): Promise<string>;
  claimable(address: string): Promise<bigint>;
  vaultStats(): Promise<VaultStats>;
  fees(): Promise<{ feeBps: number; prizeShareBps: number }>;
  clanOf(address: string): Promise<number>;
  clanIdByName(name: string): Promise<number>;
  clanInfo(id: number): Promise<ChainClan | null>;
  getMatch(id: number): Promise<ChainMatch>;
  playersOf(id: number): Promise<{ address: string; side: number }[]>;
  liveness(): Promise<number>;
  /** Current posted score for an account and window, or null when nothing is posted. */
  postedScore(account: string, startTs: number, endTs: number): Promise<number | null>;
  postScores(accounts: string[], startTs: number, endTs: number, pnlBps: number[]): Promise<{ txHash: string; blockTs: number }>;
  settle(id: number): Promise<TxOutcome>;
  voidStale(id: number): Promise<TxOutcome>;
  operatorAddress(): string | null;
  blockNumber(): Promise<number>;
  /** Match fees the Arena is holding for the vault, not collected yet. */
  vaultClaimable(): Promise<bigint>;
  /** PrizeVault.collect(). Anyone can call it; the operator pays the gas here. */
  vaultCollect(): Promise<string>;
  usdcBalance(address: string): Promise<bigint>;
  isVaultOperator(address: string): Promise<boolean>;
  /** USDC transfers into `to` in a block range, oldest first. */
  usdcInflows(to: string, fromBlock: number, toBlock: number): Promise<{ from: string; amount: bigint }[]>;
}

export interface DecodedLog {
  contract: 'arena' | 'clans' | 'vault';
  eventName: string;
  args: Record<string, unknown>;
  blockNumber: number;
  logIndex: number;
  txHash: string;
}

/** What the indexer reads. Separate from ChainLayer so it can be faked on its own. */
export interface LogSource {
  blockNumber(): Promise<number>;
  logs(fromBlock: number, toBlock: number): Promise<DecodedLog[]>;
  blockTs(blockNumber: number): Promise<number>;
}

/** Name of the custom error a contract call reverted with, or null if it was something else. */
export function revertName(e: unknown): string | null {
  if (e instanceof BaseError) {
    const r = e.walk((x) => x instanceof ContractFunctionRevertedError);
    if (r instanceof ContractFunctionRevertedError) return r.data?.errorName ?? r.reason ?? 'reverted';
  }
  return null;
}

type Addr = `0x${string}`;

export class ViemChain implements ChainLayer, LogSource {
  readonly pub: PublicClient;
  private wallet: WalletClient | null = null;
  private account: Account | null = null;
  private queue = new SerialQueue();
  private nowCache: { at: number; value: number } | null = null;
  private livenessCache: number | null = null;
  private tsCache = new Map<number, number>();
  private pendingOk = true;

  constructor(
    private cfg: Pick<Config, 'rpcUrl' | 'chainId' | 'operatorKey'>,
    readonly dep: Deployment,
  ) {
    const chain = chainFor(cfg.chainId, cfg.rpcUrl);
    const pollingInterval = cfg.chainId === 31337 ? 250 : 2000;
    this.pub = createPublicClient({ chain, transport: http(cfg.rpcUrl), pollingInterval }) as PublicClient;
    if (cfg.operatorKey) {
      this.account = privateKeyToAccount(cfg.operatorKey);
      this.wallet = createWalletClient({ chain, transport: http(cfg.rpcUrl), account: this.account, pollingInterval });
    }
  }

  hasOperator(): boolean {
    return this.wallet !== null;
  }
  operatorAddress(): string | null {
    return this.account?.address ?? null;
  }

  /**
   * Chain time. Prefers the pending block so the clock keeps moving on a quiet chain
   * (anvil only mines on demand) and still follows evm_increaseTime warps.
   */
  async now(): Promise<number> {
    if (this.nowCache && Date.now() - this.nowCache.at < 700) return this.nowCache.value;
    const latest = Number((await this.pub.getBlock({ blockTag: 'latest' })).timestamp);
    let value = latest;
    if (this.pendingOk) {
      try {
        const pending = await this.pub.getBlock({ blockTag: 'pending' });
        value = Math.max(latest, Number(pending.timestamp));
      } catch {
        this.pendingOk = false;
      }
    }
    this.nowCache = { at: Date.now(), value };
    return value;
  }

  private read<T>(address: Addr, abi: Abi, functionName: string, args: unknown[] = []): Promise<T> {
    return this.pub.readContract({ address, abi, functionName, args }) as Promise<T>;
  }

  /** Simulates against the pending block (falls back to latest), so time checks see the next block's clock. */
  private async simulate(address: Addr, abi: Abi, functionName: string, args: unknown[]): Promise<void> {
    if (!this.account) throw new Error('Operator key is not set');
    const base = { address, abi, functionName, args, account: this.account };
    if (this.pendingOk) {
      try {
        await this.pub.simulateContract({ ...base, blockTag: 'pending' });
        return;
      } catch (e) {
        if (revertName(e)) throw e;
        // Not a revert: the node may not support pending calls. Try latest.
      }
    }
    await this.pub.simulateContract(base);
  }

  /** Simulate, send and wait for one operator transaction. Serialized: one nonce at a time. */
  private send(address: Addr, abi: Abi, functionName: string, args: unknown[]) {
    return this.queue.run(async () => {
      if (!this.wallet || !this.account) throw new Error('Operator key is not set');
      await this.simulate(address, abi, functionName, args);
      let gas: bigint | undefined;
      try {
        const est = await this.pub.estimateContractGas({ address, abi, functionName, args, account: this.account, blockTag: 'pending' });
        gas = (est * 13n) / 10n + 20_000n;
      } catch {
        gas = undefined; // let the wallet client estimate
      }
      const hash = await this.wallet.writeContract({
        address,
        abi,
        functionName,
        args,
        account: this.account,
        chain: this.wallet.chain,
        gas,
      });
      const receipt = await this.pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
      if (receipt.status !== 'success') throw new Error(`Transaction ${hash} reverted`);
      this.nowCache = null;
      return receipt;
    });
  }

  private async sendOutcome(address: Addr, abi: Abi, functionName: string, args: unknown[]): Promise<TxOutcome> {
    try {
      const receipt = await this.send(address, abi, functionName, args);
      return { ok: true, txHash: receipt.transactionHash, blockTs: await this.blockTs(Number(receipt.blockNumber)) };
    } catch (e) {
      const name = revertName(e);
      if (name) return { ok: false, reason: name };
      throw e;
    }
  }

  private matchIdFrom(receipt: { logs: readonly unknown[] }): number {
    const logs = parseEventLogs({ abi: arenaAbi, logs: receipt.logs as never, eventName: 'MatchCreated' }) as unknown as {
      args: { matchId: bigint };
    }[];
    if (logs.length === 0) throw new Error('MatchCreated log not found');
    return Number(logs[0].args.matchId);
  }

  async createFFA(p: { stake: bigint; startTs: number; duration: number; maxPlayers: number; payoutBps: number[] }) {
    const receipt = await this.send(this.dep.arena, arenaAbi, 'createFFA', [
      p.stake,
      BigInt(p.startTs),
      BigInt(p.duration),
      p.maxPlayers,
      p.payoutBps,
    ]);
    return { matchId: this.matchIdFrom(receipt), txHash: receipt.transactionHash as string };
  }

  async createClanWar(p: { stake: bigint; startTs: number; duration: number; perSide: number; clanA: number; clanB: number }) {
    const receipt = await this.send(this.dep.arena, arenaAbi, 'createClanWar', [
      p.stake,
      BigInt(p.startTs),
      BigInt(p.duration),
      p.perSide,
      BigInt(p.clanA),
      BigInt(p.clanB),
    ]);
    return { matchId: this.matchIdFrom(receipt), txHash: receipt.transactionHash as string };
  }

  async fundFromVault(matchId: number, amount: bigint): Promise<string> {
    const r = await this.send(this.dep.prizeVault, prizeVaultAbi, 'fund', [BigInt(matchId), amount]);
    return r.transactionHash;
  }

  async vaultDeposit(amount: bigint, source: string): Promise<string> {
    if (!this.account) throw new Error('Operator key is not set');
    const allowance = await this.read<bigint>(this.dep.usdc, usdcAbi, 'allowance', [this.account.address, this.dep.prizeVault]);
    if (allowance < amount) await this.send(this.dep.usdc, usdcAbi, 'approve', [this.dep.prizeVault, amount]);
    const r = await this.send(this.dep.prizeVault, prizeVaultAbi, 'deposit', [amount, source]);
    return r.transactionHash;
  }

  claimable(address: string): Promise<bigint> {
    return this.read<bigint>(this.dep.arena, arenaAbi, 'claimable', [address]);
  }

  async vaultStats(): Promise<VaultStats> {
    const v = this.dep.prizeVault;
    const [balance, totalDeposited, totalFromFees, totalFunded] = await Promise.all([
      this.read<bigint>(v, prizeVaultAbi, 'balance'),
      this.read<bigint>(v, prizeVaultAbi, 'totalDeposited'),
      this.read<bigint>(v, prizeVaultAbi, 'totalFromFees'),
      this.read<bigint>(v, prizeVaultAbi, 'totalFunded'),
    ]);
    return { balance, totalDeposited, totalFromFees, totalFunded };
  }

  async fees(): Promise<{ feeBps: number; prizeShareBps: number }> {
    const [feeBps, prizeShareBps] = await Promise.all([
      this.read<number>(this.dep.arena, arenaAbi, 'feeBps'),
      this.read<number>(this.dep.arena, arenaAbi, 'prizeShareBps'),
    ]);
    return { feeBps: Number(feeBps), prizeShareBps: Number(prizeShareBps) };
  }

  async clanOf(address: string): Promise<number> {
    return Number(await this.read<bigint>(this.dep.clans, clansAbi, 'clanOf', [address]));
  }

  async clanIdByName(name: string): Promise<number> {
    return Number(await this.read<bigint>(this.dep.clans, clansAbi, 'clanByName', [keccak256(toBytes(name))]));
  }

  async clanInfo(id: number): Promise<ChainClan | null> {
    const r = await this.read<[string, string, boolean, number, number, number, number]>(this.dep.clans, clansAbi, 'clans', [
      BigInt(id),
    ]);
    if (!r || /^0x0{40}$/.test(r[1])) return null;
    return {
      name: r[0],
      leader: r[1].toLowerCase(),
      open: r[2],
      members: Number(r[3]),
      wins: Number(r[4]),
      losses: Number(r[5]),
      draws: Number(r[6]),
    };
  }

  async getMatch(id: number): Promise<ChainMatch> {
    const m = await this.read<{
      creator: string;
      mode: number;
      state: number;
      maxPlayers: number;
      startTs: bigint;
      endTs: bigint;
      stake: bigint;
      feeBps: number;
      clanA: bigint;
      clanB: bigint;
      payoutBps: readonly number[];
    }>(this.dep.arena, arenaAbi, 'getMatch', [BigInt(id)]);
    return {
      creator: m.creator.toLowerCase(),
      mode: Number(m.mode),
      state: Number(m.state),
      maxPlayers: Number(m.maxPlayers),
      startTs: Number(m.startTs),
      endTs: Number(m.endTs),
      stake: m.stake,
      feeBps: Number(m.feeBps),
      clanA: Number(m.clanA),
      clanB: Number(m.clanB),
      payoutBps: m.payoutBps.map(Number),
    };
  }

  async playersOf(id: number): Promise<{ address: string; side: number }[]> {
    const addrs = await this.read<readonly string[]>(this.dep.arena, arenaAbi, 'playersOf', [BigInt(id)]);
    const sides = await Promise.all(addrs.map((a) => this.read<number>(this.dep.arena, arenaAbi, 'sideOf', [BigInt(id), a])));
    return addrs.map((a, i) => ({ address: a.toLowerCase(), side: Number(sides[i]) || 1 }));
  }

  async liveness(): Promise<number> {
    if (this.livenessCache === null) {
      this.livenessCache = Number(await this.read<bigint>(this.dep.scoreSource, scoreSourceAbi, 'liveness'));
      setTimeout(() => (this.livenessCache = null), 60_000).unref();
    }
    return this.livenessCache;
  }

  /**
   * scoreOf cannot tell "nothing posted" from "posted 0, not final", so ask the contract
   * whether a post would be rejected as a duplicate.
   */
  async postedScore(account: string, startTs: number, endTs: number): Promise<number | null> {
    const args = [account, BigInt(startTs), BigInt(endTs)];
    try {
      await this.simulate(this.dep.scoreSource, scoreSourceAbi, 'post', [...args, 0n]);
      return null;
    } catch (e) {
      if (revertName(e) !== 'AlreadyPosted') throw e;
    }
    const [pnl] = await this.read<[bigint, boolean]>(this.dep.scoreSource, scoreSourceAbi, 'scoreOf', args);
    return Number(pnl);
  }

  async postScores(accounts: string[], startTs: number, endTs: number, pnlBps: number[]) {
    const receipt = await this.send(this.dep.scoreSource, scoreSourceAbi, 'postBatch', [
      accounts,
      BigInt(startTs),
      BigInt(endTs),
      pnlBps.map((b) => BigInt(b)),
    ]);
    return { txHash: receipt.transactionHash as string, blockTs: await this.blockTs(Number(receipt.blockNumber)) };
  }

  settle(id: number): Promise<TxOutcome> {
    return this.sendOutcome(this.dep.arena, arenaAbi, 'settle', [BigInt(id)]);
  }

  vaultClaimable(): Promise<bigint> {
    return this.read<bigint>(this.dep.arena, arenaAbi, 'claimable', [this.dep.prizeVault]);
  }

  async vaultCollect(): Promise<string> {
    const r = await this.send(this.dep.prizeVault, prizeVaultAbi, 'collect', []);
    return r.transactionHash;
  }

  usdcBalance(address: string): Promise<bigint> {
    return this.read<bigint>(this.dep.usdc, usdcAbi, 'balanceOf', [address]);
  }

  isVaultOperator(address: string): Promise<boolean> {
    return this.read<boolean>(this.dep.prizeVault, prizeVaultAbi, 'isOperator', [address]);
  }

  async usdcInflows(to: string, fromBlock: number, toBlock: number): Promise<{ from: string; amount: bigint }[]> {
    const logs = await this.pub.getLogs({
      address: this.dep.usdc,
      event: parseAbiItem('event Transfer(address indexed from, address indexed to, uint256 value)'),
      args: { to: to as Addr },
      fromBlock: BigInt(fromBlock),
      toBlock: BigInt(toBlock),
    });
    return logs.map((l) => ({ from: String(l.args.from).toLowerCase(), amount: BigInt(l.args.value ?? 0n) }));
  }

  voidStale(id: number): Promise<TxOutcome> {
    return this.sendOutcome(this.dep.arena, arenaAbi, 'voidStale', [BigInt(id)]);
  }

  // ------------------------------------------------------------ LogSource

  async blockNumber(): Promise<number> {
    return Number(await this.pub.getBlockNumber({ cacheTime: 0 }));
  }

  async blockTs(blockNumber: number): Promise<number> {
    const hit = this.tsCache.get(blockNumber);
    if (hit !== undefined) return hit;
    const ts = Number((await this.pub.getBlock({ blockNumber: BigInt(blockNumber) })).timestamp);
    this.tsCache.set(blockNumber, ts);
    if (this.tsCache.size > 2000) this.tsCache.delete(this.tsCache.keys().next().value!);
    return ts;
  }

  async logs(fromBlock: number, toBlock: number): Promise<DecodedLog[]> {
    const sources: [Addr, Abi, DecodedLog['contract']][] = [
      [this.dep.arena, arenaAbi, 'arena'],
      [this.dep.clans, clansAbi, 'clans'],
      [this.dep.prizeVault, prizeVaultAbi, 'vault'],
    ];
    const raw = await this.pub.getLogs({
      address: sources.map((s) => s[0]),
      fromBlock: BigInt(fromBlock),
      toBlock: BigInt(toBlock),
    });
    const out: DecodedLog[] = [];
    for (const log of raw) {
      const src = sources.find((s) => s[0].toLowerCase() === log.address.toLowerCase());
      if (!src) continue;
      try {
        const d = decodeEventLog({ abi: src[1], data: log.data, topics: log.topics }) as unknown as {
          eventName: string;
          args: Record<string, unknown>;
        };
        out.push({
          contract: src[2],
          eventName: d.eventName,
          args: d.args ?? {},
          blockNumber: Number(log.blockNumber),
          logIndex: Number(log.logIndex),
          txHash: log.transactionHash ?? '',
        });
      } catch {
        // Not one of ours.
      }
    }
    out.sort((a, b) => a.blockNumber - b.blockNumber || a.logIndex - b.logIndex);
    return out;
  }
}
