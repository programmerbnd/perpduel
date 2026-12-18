import type { ChainLayer } from './chain.js';
import type { Store } from './db.js';
import type { Game } from './game/service.js';
import type { HlSource } from './hl/types.js';

export interface FlywheelConfig {
  revenueSweep: boolean;
  operatorUsdcReserve: bigint;
  sweepMinUsdc: bigint;
  tokenFeeSenders: string[];
  builderAddress: string | null;
  logRange: number;
}

interface Intent {
  key: string;
  ts: number;
  amount: string;
  source: 'token' | 'bot';
  depositedBefore: string;
  balanceBefore: string;
}

const K_CURSOR = 'sweep.cursor';
const K_TOKEN = 'sweep.pending.token';
const K_INTENT = 'sweep.intent';
const K_SEQ = 'sweep.seq';

/**
 * Keeps money moving into the prize vault without anyone pressing a button:
 * collects the vault's share of match fees from the Arena, and sweeps USDC that lands on the
 * operator wallet (bot and token fee revenue) into the vault with a source tag.
 */
export class Flywheel {
  constructor(
    private store: Store,
    private chain: ChainLayer,
    private hl: Pick<HlSource, 'builderRewards'>,
    private cfg: FlywheelConfig,
    private game: Game | null = null,
    private log: (msg: string) => void = () => {},
  ) {}

  async tick(): Promise<void> {
    if (this.chain.hasOperator()) {
      await this.collect();
      if (this.cfg.revenueSweep) await this.sweep();
    }
    if (this.game) this.game.vaultBalance = (await this.chain.vaultStats()).balance;
  }

  /** PrizeVault.collect() whenever the Arena holds fees for the vault. */
  async collect(): Promise<boolean> {
    const due = await this.chain.vaultClaimable();
    if (due <= 0n) return false;
    const tx = await this.chain.vaultCollect();
    this.log(`flywheel: collected ${due} match fee units into the vault, tx ${tx}`);
    return true;
  }

  private pendingToken(): bigint {
    return BigInt(this.store.kvGet(K_TOKEN) || '0');
  }

  private logSweep(i: Intent, tx: string | null): void {
    this.store.tx(() => {
      this.store.addSweep({ key: i.key, ts: i.ts, amount: i.amount, source: i.source, tx });
      if (i.source === 'token') {
        const left = this.pendingToken() - BigInt(i.amount);
        this.store.kvSet(K_TOKEN, (left > 0n ? left : 0n).toString());
      }
      this.store.kvSet(K_INTENT, '');
    });
  }

  /** A sweep that was sent but not logged (crash in between) is logged once, not sent again. */
  private async recover(operator: string): Promise<void> {
    const raw = this.store.kvGet(K_INTENT);
    if (!raw) return;
    const i = JSON.parse(raw) as Intent;
    const [stats, bal] = await Promise.all([this.chain.vaultStats(), this.chain.usdcBalance(operator)]);
    const landed = stats.totalDeposited >= BigInt(i.depositedBefore) + BigInt(i.amount) && bal <= BigInt(i.balanceBefore) - BigInt(i.amount);
    if (landed) {
      this.logSweep(i, null);
      this.log(`flywheel: sweep ${i.key} had landed before a restart, logged it`);
    } else {
      this.store.kvSet(K_INTENT, '');
    }
  }

  /** Reads new USDC transfers to the operator and remembers how much came from token fee senders. */
  private async tagInflows(operator: string): Promise<void> {
    const head = await this.chain.blockNumber();
    const raw = this.store.kvGet(K_CURSOR);
    if (raw === null) {
      this.store.kvSet(K_CURSOR, String(head)); // first run: what is already there counts as "bot"
      return;
    }
    let from = Number(raw) + 1;
    const senders = new Set(this.cfg.tokenFeeSenders);
    for (let chunk = 0; chunk < 20 && from <= head; chunk++) {
      const to = Math.min(head, from + Math.max(1, this.cfg.logRange) - 1);
      let token = 0n;
      if (senders.size > 0) {
        for (const t of await this.chain.usdcInflows(operator, from, to)) if (senders.has(t.from)) token += t.amount;
      }
      this.store.tx(() => {
        if (token > 0n) this.store.kvSet(K_TOKEN, (this.pendingToken() + token).toString());
        this.store.kvSet(K_CURSOR, String(to));
      });
      from = to + 1;
    }
  }

  /** Deposits operator USDC above the reserve into the vault. Returns the sweeps it made. */
  async sweep(): Promise<{ amount: bigint; source: string }[]> {
    const operator = this.chain.operatorAddress();
    if (!operator) return [];
    await this.recover(operator);
    await this.tagInflows(operator);
    const bal = await this.chain.usdcBalance(operator);
    const avail = bal - this.cfg.operatorUsdcReserve;
    if (avail <= 0n || avail < this.cfg.sweepMinUsdc) return [];
    const pending = this.pendingToken();
    const tokenPart = pending < avail ? pending : avail;
    const parts: { amount: bigint; source: 'token' | 'bot' }[] = [];
    if (tokenPart > 0n) parts.push({ amount: tokenPart, source: 'token' });
    if (avail - tokenPart > 0n) parts.push({ amount: avail - tokenPart, source: 'bot' });
    const now = await this.chain.now();
    const done: { amount: bigint; source: string }[] = [];
    let balance = bal;
    for (const part of parts) {
      const seq = Number(this.store.kvGet(K_SEQ) || '0') + 1;
      const stats = await this.chain.vaultStats();
      const intent: Intent = {
        key: `${now}-${seq}`,
        ts: now,
        amount: part.amount.toString(),
        source: part.source,
        depositedBefore: stats.totalDeposited.toString(),
        balanceBefore: balance.toString(),
      };
      this.store.tx(() => {
        this.store.kvSet(K_SEQ, String(seq));
        this.store.kvSet(K_INTENT, JSON.stringify(intent));
      });
      let tx: string;
      try {
        tx = await this.chain.vaultDeposit(part.amount, part.source);
      } catch (e) {
        // Nothing was confirmed. recover() checks the chain next tick before anything is sent again.
        this.log(`flywheel: sweep of ${part.amount} (${part.source}) failed: ${(e as Error).message}`);
        return done;
      }
      this.logSweep(intent, tx);
      balance -= part.amount;
      done.push(part);
      this.log(`flywheel: swept ${part.amount} USDC units into the vault, source "${part.source}", tx ${tx}`);
    }
    return done;
  }

  /** Builder rewards accrued on Hyperliquid in USD. Null when there is no builder or no number to show. */
  async builderMeter(): Promise<number | null> {
    if (!this.cfg.builderAddress) return null;
    try {
      return await this.hl.builderRewards(this.cfg.builderAddress);
    } catch {
      return null;
    }
  }
}
