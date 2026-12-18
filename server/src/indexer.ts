import type { DecodedLog, LogSource } from './chain.js';
import type { Store } from './db.js';

const CURSOR = 'indexer.cursor';

export interface IndexerHooks {
  /** A player joined a match. Called inside the indexer's transaction. */
  joined?(matchId: number, address: string, now: number): void;
}

const n = (v: unknown): number => Number(v as bigint | number);
const s = (v: unknown): string => String(v).toLowerCase();

/**
 * Polls Arena, Clans and PrizeVault logs in small block ranges and mirrors them into sqlite.
 * Each range and its cursor are written in one transaction, so a restart resumes exactly
 * where it stopped and no log is applied twice.
 */
export class Indexer {
  constructor(
    private store: Store,
    private source: LogSource,
    private opts: { deployBlock: number; range: number; now: () => Promise<number> },
    private hooks: IndexerHooks = {},
    private log: (msg: string) => void = () => {},
  ) {}

  cursor(): number {
    const raw = this.store.kvGet(CURSOR);
    return raw === null ? this.opts.deployBlock - 1 : Number(raw);
  }

  /** Index up to the chain head. Returns the number of logs applied. */
  async tick(): Promise<number> {
    const head = await this.source.blockNumber();
    let from = this.cursor() + 1;
    let applied = 0;
    while (from <= head) {
      const to = Math.min(head, from + this.opts.range - 1);
      const logs = await this.source.logs(from, to);
      const ts = new Map<number, number>();
      for (const l of logs) {
        if (!ts.has(l.blockNumber)) ts.set(l.blockNumber, await this.source.blockTs(l.blockNumber));
      }
      const now = logs.length ? await this.opts.now() : 0;
      this.store.tx(() => {
        for (const l of logs) this.apply(l, ts.get(l.blockNumber) ?? 0, now);
        this.store.kvSet(CURSOR, String(to));
      });
      applied += logs.length;
      from = to + 1;
    }
    return applied;
  }

  apply(l: DecodedLog, blockTs: number, now: number): void {
    if (l.contract === 'arena') this.arena(l, blockTs, now);
    else if (l.contract === 'clans') this.clans(l);
    else this.vault(l, blockTs);
  }

  private arena(l: DecodedLog, blockTs: number, now: number): void {
    const a = l.args;
    const id = n(a.matchId);
    switch (l.eventName) {
      case 'MatchCreated':
        this.store.upsertMatchChain({
          id,
          creator: s(a.creator),
          mode: n(a.mode),
          maxPlayers: n(a.maxPlayers),
          startTs: n(a.startTs),
          endTs: n(a.endTs),
          stake: String(a.stake),
          clanA: n(a.clanA),
          clanB: n(a.clanB),
          payoutBps: (a.payoutBps as readonly number[]).map(Number),
        });
        break;
      case 'Joined':
        this.store.addPlayer(id, s(a.player), n(a.side));
        this.hooks.joined?.(id, s(a.player), now);
        break;
      case 'Left':
        this.store.removePlayer(id, s(a.player));
        break;
      case 'Sponsored':
        this.store.addBonus(id, BigInt(a.amount as bigint));
        break;
      case 'Credited':
        this.store.addCredit(id, s(a.player), BigInt(a.amount as bigint));
        break;
      case 'Settled': {
        const ranked = a.ranked as readonly string[];
        const pnl = a.pnlBps as readonly bigint[];
        ranked.forEach((addr, i) => {
          if (!this.store.player(id, addr)) this.store.addPlayer(id, addr, 1);
          this.store.setPlayer(id, addr, { rank: i + 1, pnl_bps: Number(pnl[i]) });
        });
        this.store.setMatch(id, {
          state: 'settled',
          prize: String(a.prize),
          fee: String(a.fee),
          settled_ts: blockTs,
          settle_tx: l.txHash,
          settle_sent: 1,
        });
        break;
      }
      case 'TeamSettled': {
        const side = n(a.winningSide);
        this.store.setMatch(id, {
          state: 'settled',
          draw: side === 0 ? 1 : 0,
          winning_side: side === 0 ? null : side,
          avg_a: n(a.avgA),
          avg_b: n(a.avgB),
          prize: String(a.prize),
          fee: String(a.fee),
          settled_ts: blockTs,
          settle_tx: l.txHash,
          settle_sent: 1,
        });
        break;
      }
      case 'Voided':
        this.store.setMatch(id, {
          state: 'voided',
          void_reason: String(a.reason),
          prize: '0',
          fee: '0',
          settled_ts: blockTs,
          settle_tx: l.txHash,
          settle_sent: 1,
        });
        break;
      default:
        break; // Claimed and admin events need no mirror.
    }
  }

  private clans(l: DecodedLog): void {
    const a = l.args;
    const id = n(a.clanId);
    switch (l.eventName) {
      case 'ClanCreated':
        this.store.upsertClan({ id, name: String(a.name), leader: s(a.leader), open: Boolean(a.open) });
        break;
      case 'Joined':
        this.store.addClanMember(id, s(a.member));
        break;
      case 'Left':
        this.store.removeClanMember(id, s(a.member));
        break;
      case 'LeaderChanged':
        this.store.setClan(id, { leader: s(a.leader) });
        break;
      case 'OpenSet':
        this.store.setClan(id, { open: a.open ? 1 : 0 });
        break;
      case 'ResultRecorded':
        this.store.bumpClanResult(id, n(a.result));
        break;
      default:
        break;
    }
  }

  private vault(l: DecodedLog, blockTs: number): void {
    const a = l.args;
    const base = { match_id: null, source: null, sender: null, ts: blockTs, tx_hash: l.txHash };
    switch (l.eventName) {
      case 'Deposited':
        this.store.addVaultEvent({ ...base, kind: 'deposited', amount: String(a.amount), source: String(a.source), sender: s(a.from) });
        break;
      case 'FeesCollected':
        this.store.addVaultEvent({ ...base, kind: 'fees', amount: String(a.amount) });
        break;
      case 'Funded':
        this.store.addVaultEvent({ ...base, kind: 'funded', amount: String(a.amount), match_id: n(a.matchId) });
        break;
      default:
        break;
    }
  }
}
