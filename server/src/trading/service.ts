import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import type { Store } from '../db.js';
import { decryptSecret, encryptSecret } from './crypto.js';
import { OrderError, buildCloseOrder, buildOpenOrder, builderFee, maxFeeRate, type AssetInfo, type OrderParams } from './orders.js';

export type OrderStatus =
  | { kind: 'filled'; totalSz: string; avgPx: string }
  | { kind: 'resting' }
  | { kind: 'error'; message: string };

/** The slice of Hyperliquid the trading path needs. Faked in tests. */
export interface HlExchange {
  universe(): Promise<AssetInfo[]>;
  mids(): Promise<Record<string, string>>;
  /** Signed size of the user's position in a coin, 0 when flat. */
  positionSize(address: string, coin: string): Promise<number>;
  agentApproved(address: string, agent: string): Promise<boolean>;
  /** Max builder fee the user approved for this builder, in tenths of a bp. */
  maxBuilderFee(address: string, builder: string): Promise<number>;
  updateLeverage(agentKey: `0x${string}`, asset: number, leverage: number): Promise<void>;
  order(agentKey: `0x${string}`, params: OrderParams): Promise<OrderStatus>;
}

export interface TradeResult {
  ok: boolean;
  /** One line for the chat. */
  text: string;
  /** The user still has to approve the agent or builder fee in the web app. */
  needsSetup?: boolean;
}

/** What the bot core calls. */
export interface Trader {
  open(address: string, p: { coin: string; isBuy: boolean; leverage: number; marginUsd: number }): Promise<TradeResult>;
  close(address: string, p: { coin: string; pct: number }): Promise<TradeResult>;
}

export interface TradeSetup {
  agentAddress: string;
  agentName: string;
  agentApproved: boolean;
  builderAddress: string | null;
  builderFeeTenthsBps: number;
  maxFeeRate: string;
  builderApproved: boolean;
  hyperliquidChain: 'Mainnet' | 'Testnet';
}

export const AGENT_NAME = 'PerpDuel';

/**
 * In-bot trading. The server holds an API agent key per user, encrypted at rest. Agents can
 * place and cancel orders only: Hyperliquid does not let an agent withdraw.
 */
export class TradingService implements Trader {
  constructor(
    private store: Store,
    private ex: HlExchange,
    private cfg: { agentKeySecret: string; builderAddress: string | null; builderFeeTenthsBps: number; hlTestnet: boolean },
  ) {}

  private builder() {
    return builderFee(this.cfg.builderAddress, this.cfg.builderFeeTenthsBps);
  }

  private setup(address: string): TradeSetup | null {
    const a = this.store.agent(address);
    if (!a) return null;
    return {
      agentAddress: a.agent_address,
      agentName: AGENT_NAME,
      agentApproved: a.agent_approved === 1,
      builderAddress: this.cfg.builderAddress,
      builderFeeTenthsBps: this.cfg.builderFeeTenthsBps,
      maxFeeRate: maxFeeRate(this.cfg.builderFeeTenthsBps),
      builderApproved: a.builder_approved === 1 || !this.builder(),
      hyperliquidChain: this.cfg.hlTestnet ? 'Testnet' : 'Mainnet',
    };
  }

  status(address: string): TradeSetup | null {
    return this.setup(address);
  }

  /** Idempotent: an address keeps its agent, so nobody else can rotate it away. */
  getOrCreateAgent(address: string): TradeSetup {
    const existing = this.store.agent(address);
    if (!existing) {
      const key = generatePrivateKey();
      this.store.saveAgent(address, privateKeyToAccount(key).address, encryptSecret(key, this.cfg.agentKeySecret));
    } else if (this.readKey(existing.enc_key) === null) {
      // AGENT_KEY_SECRET changed: the stored key is unreadable for good. Issue a new agent to approve.
      const key = generatePrivateKey();
      this.store.replaceAgent(address, privateKeyToAccount(key).address, encryptSecret(key, this.cfg.agentKeySecret));
    }
    return this.setup(address)!;
  }

  /** The agent key, or null when it cannot be decrypted with the current AGENT_KEY_SECRET. */
  private readKey(encKey: string): `0x${string}` | null {
    try {
      return decryptSecret(encKey, this.cfg.agentKeySecret) as `0x${string}`;
    } catch {
      return null;
    }
  }

  /** After the user signed approveAgent and approveBuilderFee in the web app, read both back from Hyperliquid. */
  async confirm(address: string): Promise<TradeSetup | null> {
    const a = this.store.agent(address);
    if (!a) return null;
    const b = this.builder();
    const [agentOk, fee] = await Promise.all([
      this.ex.agentApproved(address, a.agent_address),
      b ? this.ex.maxBuilderFee(address, b.b) : Promise.resolve(0),
    ]);
    this.store.setAgentFlags(address, agentOk, b ? fee >= b.f : true);
    return this.setup(address);
  }

  private ready(address: string): { key: `0x${string}` } | { error: string } {
    const a = this.store.agent(address);
    const s = this.setup(address);
    if (!a || !s || !s.agentApproved) return { error: 'Trading is not set up for your wallet yet.' };
    if (!s.builderApproved) return { error: 'The builder fee is not approved yet.' };
    const key = this.readKey(a.enc_key);
    if (key === null) return { error: 'Your trading key on this server can no longer be read. Set up trading again.' };
    return { key };
  }

  private async asset(coin: string): Promise<AssetInfo> {
    const universe = await this.ex.universe();
    const hit = universe.find((u) => u.name === coin) ?? universe.find((u) => u.name.toLowerCase() === coin.toLowerCase());
    if (!hit) throw new OrderError(`${coin.toUpperCase()} is not a Hyperliquid perp`);
    return hit;
  }

  private static statusText(s: OrderStatus, verb: string): TradeResult {
    if (s.kind === 'filled') return { ok: true, text: `${verb} ${s.totalSz} at ${s.avgPx}.` };
    if (s.kind === 'resting') return { ok: true, text: 'Order is resting on the book.' };
    return { ok: false, text: `Hyperliquid said no: ${s.message}` };
  }

  async open(address: string, p: { coin: string; isBuy: boolean; leverage: number; marginUsd: number }): Promise<TradeResult> {
    const r = this.ready(address);
    if ('error' in r) return { ok: false, text: r.error, needsSetup: true };
    try {
      const asset = await this.asset(p.coin);
      const mid = Number((await this.ex.mids())[asset.name]);
      const params = buildOpenOrder({ asset, isBuy: p.isBuy, leverage: p.leverage, marginUsd: p.marginUsd, mid, builder: this.builder() });
      await this.ex.updateLeverage(r.key, asset.index, p.leverage);
      const st = await this.ex.order(r.key, params);
      return TradingService.statusText(st, `${p.isBuy ? 'Long' : 'Short'} ${asset.name} ${p.leverage}x filled:`);
    } catch (e) {
      return { ok: false, text: e instanceof OrderError ? e.message : `Order failed: ${(e as Error).message}` };
    }
  }

  async close(address: string, p: { coin: string; pct: number }): Promise<TradeResult> {
    const r = this.ready(address);
    if ('error' in r) return { ok: false, text: r.error, needsSetup: true };
    try {
      const asset = await this.asset(p.coin);
      const [szi, mids] = await Promise.all([this.ex.positionSize(address, asset.name), this.ex.mids()]);
      const params = buildCloseOrder({ asset, szi, pct: p.pct, mid: Number(mids[asset.name]), builder: this.builder() });
      const st = await this.ex.order(r.key, params);
      return TradingService.statusText(st, `Closed ${p.pct >= 100 ? '' : p.pct + '% of '}${asset.name}:`);
    } catch (e) {
      return { ok: false, text: e instanceof OrderError ? e.message : `Close failed: ${(e as Error).message}` };
    }
  }
}
