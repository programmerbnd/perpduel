import { computePnl, type PnlResult } from './pnl.js';
import type { HlSource } from './hl/types.js';

/**
 * Score one account from its start snapshot to now. Used for the final score (called right
 * after endTs) and for live boards. Flows are read from the snapshot time, in Hyperliquid's clock.
 */
export async function scoreAccount(
  hl: HlSource,
  address: string,
  e0: number,
  e0Ms: number,
  minEquity: number,
  nowMs: number = Date.now(),
): Promise<PnlResult & { e1: number }> {
  const [e1, flows] = await Promise.all([hl.accountValue(address), hl.ledger(address, e0Ms, nowMs)]);
  return { ...computePnl({ e0, e1, flows: flows.map((f) => f.delta), minEquity }), e1 };
}
