import type { Store } from './db.js';
import { WEEK, autoCap, groupBountyCap, type OutflowKind } from './game/rules.js';

export interface GrantRequest {
  kind: OutflowKind;
  /** What the rule for this kind asks for, USDC base units. */
  want: bigint;
  /** Vault balance right now. */
  vault: bigint;
  /** Chain time. */
  now: number;
  chatId?: number | null;
  /** Bounty holder, for the one-payout-per-player rule. */
  address?: string | null;
}

export interface Grant {
  amount: bigint;
  /** Why the amount is lower than asked, or zero. */
  reason: string | null;
}

const minBig = (a: bigint, b: bigint): bigint => (a < b ? a : b);

/**
 * The one place that decides how much the vault may pay out on its own. Every automatic outflow
 * (event bonuses and bounties) asks here first and is logged here after. Rules, per rolling 7 days:
 * all automatic outflow <= 8% of the vault, bounties in one group <= 1% of the vault, one bounty
 * payout per player. The Season Finale has its own once-a-season rule and sits outside the 8%.
 */
export class OutflowBudget {
  constructor(private store: Store) {}

  private rows(now: number) {
    return this.store.outflowsSince(now - WEEK);
  }

  /** Automatic outflow in the last 7 days that counts against the 8% cap. */
  used7d(now: number): bigint {
    return this.rows(now)
      .filter((o) => o.kind !== 'finale')
      .reduce((s, o) => s + BigInt(o.amount), 0n);
  }

  cap(vault: bigint): bigint {
    return autoCap(vault);
  }

  remaining(vault: bigint, now: number): bigint {
    const left = this.cap(vault) - this.used7d(now);
    return left > 0n ? left : 0n;
  }

  grant(r: GrantRequest): Grant {
    if (r.want <= 0n) return { amount: 0n, reason: 'nothing asked' };
    if (r.vault <= 0n) return { amount: 0n, reason: 'the vault is empty' };
    let amount = minBig(r.want, r.vault);
    let reason: string | null = null;
    if (r.kind === 'finale') return { amount, reason };

    const rows = this.rows(r.now);
    if (r.kind === 'bounty') {
      const who = (r.address ?? '').toLowerCase();
      if (rows.some((o) => o.kind === 'bounty' && o.address === who)) return { amount: 0n, reason: 'one bounty payout per player per 7 days' };
      const groupUsed = rows.filter((o) => o.kind === 'bounty' && o.chat_id === (r.chatId ?? null)).reduce((s, o) => s + BigInt(o.amount), 0n);
      const groupLeft = groupBountyCap(r.vault) - groupUsed;
      if (groupLeft <= 0n) return { amount: 0n, reason: 'group bounty budget for the week is spent' };
      if (groupLeft < amount) {
        amount = groupLeft;
        reason = 'trimmed to the group bounty budget';
      }
    }
    const left = this.remaining(r.vault, r.now);
    if (left <= 0n) return { amount: 0n, reason: 'weekly automatic outflow cap reached' };
    if (left < amount) {
      amount = left;
      reason = 'trimmed to the weekly automatic outflow cap';
    }
    return { amount, reason };
  }

  record(o: { kind: OutflowKind; amount: bigint; now: number; matchId: number; chatId: number | null; address?: string | null; tx: string | null }): void {
    this.store.addOutflow({ ts: o.now, kind: o.kind, amount: o.amount.toString(), match_id: o.matchId, chat_id: o.chatId, address: o.address ?? null, tx: o.tx });
  }
}
