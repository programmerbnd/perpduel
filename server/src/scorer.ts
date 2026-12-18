import type { ChainLayer } from './chain.js';
import type { MatchRow, Store } from './db.js';
import type { HlSource } from './hl/types.js';
import { scoreAccount } from './scoring.js';

/** Arena.VOID_GRACE: anyone can void an unscored match this long after it ends. */
export const VOID_GRACE_SEC = 86_400;
/** A start snapshot later than this after startTs is flagged on the player. */
export const SNAPSHOT_WINDOW_SEC = 30;
/** If settle still says "not final" this long after liveness, assume a veto and post again. */
const REPOST_AFTER_SEC = 60;

/**
 * Walks every open match through: snapshot E0 at start, post scores after end, settle once
 * final, void if stuck. All progress flags live in sqlite, so it picks up after a restart.
 * Every timing decision uses chain time.
 */
export class Scorer {
  constructor(
    private store: Store,
    private chain: ChainLayer,
    private hl: HlSource,
    private cfg: { minEquityUsd: number },
    private log: (msg: string) => void = () => {},
  ) {}

  async tick(): Promise<void> {
    if (!this.chain.hasOperator()) return;
    const now = await this.chain.now();
    for (const m of this.store.openMatches()) {
      try {
        await this.step(m, now);
      } catch (e) {
        this.log(`scorer: match ${m.id}: ${(e as Error).message}`);
      }
    }
  }

  async step(m: MatchRow, now: number): Promise<void> {
    if (now < m.start_ts) return;
    if (!m.snap_done) {
      await this.snapshot(m, now);
      m = this.store.match(m.id) ?? m;
    }
    if (now < m.end_ts || m.settle_sent) return;
    if (!m.posted) {
      try {
        await this.post(m, now);
      } catch (e) {
        // Scores could not be produced for a full day (Hyperliquid down, operator broke): refund everyone.
        if (now >= m.end_ts + VOID_GRACE_SEC) {
          const v = await this.chain.voidStale(m.id);
          if (v.ok || v.reason === 'NotOpen') this.store.setMatch(m.id, { settle_sent: 1 });
        }
        throw e;
      }
      return;
    }
    const liveness = await this.chain.liveness();
    if (now >= (m.posted_at ?? m.end_ts) + liveness) {
      await this.trySettle(m, now, liveness);
      return;
    }
  }

  /** E0 for every joined player. Players are read from the chain, which is final once started. */
  private async snapshot(m: MatchRow, now: number): Promise<void> {
    const players = await this.chain.playersOf(m.id);
    const late = now > m.start_ts + SNAPSHOT_WINDOW_SEC;
    for (const p of players) {
      const row = this.store.player(m.id, p.address);
      if (!row) this.store.addPlayer(m.id, p.address, p.side);
      if (row && row.e0 !== null) continue;
      const e0 = await this.hl.accountValue(p.address);
      this.store.setPlayer(m.id, p.address, { e0, e0_ms: Date.now(), late_snapshot: late ? 1 : 0, side: p.side });
    }
    this.store.setMatch(m.id, { snap_done: 1 });
    this.log(`scorer: match ${m.id}: start snapshot for ${players.length} players${late ? ' (late)' : ''}`);
  }

  private async post(m: MatchRow, now: number): Promise<void> {
    const players = await this.chain.playersOf(m.id);
    const underfilled =
      m.mode === 0 ? players.length < 2 : !players.some((p) => p.side === 1) || !players.some((p) => p.side === 2);
    if (underfilled) {
      // settle() voids and refunds a match that never filled. No scores needed.
      const r = await this.chain.settle(m.id);
      if (r.ok || r.reason === 'NotOpen') {
        this.store.setMatch(m.id, { posted: 1, posted_at: now, settle_sent: 1 });
        this.log(`scorer: match ${m.id}: underfilled, voided`);
      } else {
        this.log(`scorer: match ${m.id}: void failed: ${r.reason}`);
      }
      return;
    }

    const accounts: string[] = [];
    const scores: number[] = [];
    for (const p of players) {
      if (!this.store.player(m.id, p.address)) this.store.addPlayer(m.id, p.address, p.side);
      const already = await this.chain.postedScore(p.address, m.start_ts, m.end_ts);
      if (already !== null) {
        this.store.setPlayer(m.id, p.address, { pnl_bps: already });
        continue;
      }
      const row = this.store.player(m.id, p.address)!;
      let pnlBps = 0;
      let noEquity = true;
      let e1: number | null = null;
      if (row.e0 !== null && row.e0_ms !== null) {
        const r = await scoreAccount(this.hl, p.address, row.e0, row.e0_ms, this.cfg.minEquityUsd);
        pnlBps = r.pnlBps;
        noEquity = r.noEquity;
        e1 = r.e1;
      }
      // No snapshot at all (server was down for the whole match): score 0, flagged.
      this.store.setPlayer(m.id, p.address, { pnl_bps: pnlBps, no_equity: noEquity ? 1 : 0, e1 });
      accounts.push(p.address);
      scores.push(pnlBps);
    }

    let postedAt = now;
    if (accounts.length > 0) {
      const r = await this.chain.postScores(accounts, m.start_ts, m.end_ts, scores);
      postedAt = r.blockTs;
      this.log(`scorer: match ${m.id}: posted ${accounts.length} scores [${scores.join(', ')}] tx ${r.txHash}`);
    }
    this.store.setMatch(m.id, { posted: 1, posted_at: postedAt, late_end: now > m.end_ts + 60 ? 1 : 0 });
  }

  private async trySettle(m: MatchRow, now: number, liveness: number): Promise<void> {
    const r = await this.chain.settle(m.id);
    if (r.ok) {
      this.store.setMatch(m.id, { settle_sent: 1, settle_tx: r.txHash });
      this.log(`scorer: match ${m.id}: settled tx ${r.txHash}`);
      return;
    }
    if (r.reason === 'NotOpen') {
      this.store.setMatch(m.id, { settle_sent: 1 });
      return;
    }
    if (r.reason === 'ScoresNotFinal') {
      if (now >= m.end_ts + VOID_GRACE_SEC) {
        const v = await this.chain.voidStale(m.id);
        if (v.ok || v.reason === 'NotOpen') {
          this.store.setMatch(m.id, { settle_sent: 1 });
          this.log(`scorer: match ${m.id}: scores never finalized, voided`);
        }
        return;
      }
      // A guardian veto clears a score. Post the missing ones again; the rest are skipped.
      if (now >= (m.posted_at ?? m.end_ts) + liveness + REPOST_AFTER_SEC) {
        this.store.setMatch(m.id, { posted: 0 });
        this.log(`scorer: match ${m.id}: scores not final after the veto window, posting again`);
      }
      return;
    }
    this.log(`scorer: match ${m.id}: settle refused: ${r.reason}`);
  }
}
