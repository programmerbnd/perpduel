import { describe, expect, it } from 'vitest';
import { flowsFromLedger, perpFlowOf } from '../src/hl/ledger.js';
import { MockHl } from '../src/hl/mock.js';
import { windowFromPortfolio } from '../src/hl/real.js';
import { MAX_BPS, MIN_BPS, computePnl } from '../src/pnl.js';
import { scoreAccount } from '../src/scoring.js';

const base = { minEquity: 10 };

describe('computePnl', () => {
  it('is plain return on starting equity with no flows', () => {
    expect(computePnl({ ...base, e0: 1000, e1: 1100, flows: [] })).toMatchObject({ pnlBps: 1000, pnl: 100, base: 1000, noEquity: false });
    expect(computePnl({ ...base, e0: 1000, e1: 965.8, flows: [] }).pnlBps).toBe(-342);
  });

  it('nets a deposit out of pnl and adds it to the base', () => {
    // +500 deposit, account ends at 1600: only 100 was earned, on 1500 of capital.
    const r = computePnl({ ...base, e0: 1000, e1: 1600, flows: [500] });
    expect(r.pnl).toBe(100);
    expect(r.base).toBe(1500);
    expect(r.pnlBps).toBe(667);
  });

  it('does not let a deposit fake a win', () => {
    expect(computePnl({ ...base, e0: 1000, e1: 2000, flows: [1000] }).pnlBps).toBe(0);
  });

  it('nets a withdrawal out without shrinking the base', () => {
    // 400 withdrawn, account ends at 650: 50 earned on the original 1000.
    const r = computePnl({ ...base, e0: 1000, e1: 650, flows: [-400] });
    expect(r.pnl).toBe(50);
    expect(r.base).toBe(1000);
    expect(r.pnlBps).toBe(500);
  });

  it('handles deposits and withdrawals together', () => {
    const r = computePnl({ ...base, e0: 1000, e1: 1250, flows: [500, -300] });
    expect(r.pnl).toBe(50); // 1250 - 1000 - 200
    expect(r.base).toBe(1500); // E0 + inflows only
    expect(r.pnlBps).toBe(333);
  });

  it('scores 0 and flags noEquity when there is nothing at stake', () => {
    expect(computePnl({ ...base, e0: 0, e1: 0, flows: [] })).toMatchObject({ pnlBps: 0, noEquity: true });
    expect(computePnl({ ...base, e0: 9.99, e1: 500, flows: [] })).toMatchObject({ pnlBps: 0, noEquity: true });
    expect(computePnl({ ...base, e0: 10, e1: 11, flows: [] })).toMatchObject({ pnlBps: 1000, noEquity: false });
  });

  it('counts a deposit toward the minimum when starting from zero', () => {
    expect(computePnl({ ...base, e0: 0, e1: 110, flows: [100] })).toMatchObject({ pnlBps: 1000, noEquity: false });
  });

  it('clamps to what the score source accepts', () => {
    expect(computePnl({ ...base, e0: 100, e1: -50, flows: [] }).pnlBps).toBe(MIN_BPS);
    expect(computePnl({ ...base, e0: 10, e1: 1_000_000, flows: [] }).pnlBps).toBe(MAX_BPS);
    expect(computePnl({ ...base, e0: 100, e1: 0, flows: [] }).pnlBps).toBe(-10_000);
  });

  it('rounds to the nearest bp and never returns -0 or NaN', () => {
    expect(computePnl({ ...base, e0: 3000, e1: 3000.14, flows: [] }).pnlBps).toBe(0);
    expect(Object.is(computePnl({ ...base, e0: 3000, e1: 2999.99, flows: [] }).pnlBps, -0)).toBe(false);
    expect(computePnl({ ...base, e0: NaN, e1: NaN, flows: [NaN] })).toMatchObject({ pnlBps: 0, noEquity: true });
  });
});

describe('ledger flows', () => {
  const me = '0xAbC0000000000000000000000000000000000001';
  it('signs each ledger type from the perp account point of view', () => {
    expect(perpFlowOf({ type: 'deposit', usdc: '250.5' }, me)).toBe(250.5);
    expect(perpFlowOf({ type: 'withdraw', usdc: '100', fee: '1' }, me)).toBe(-101);
    expect(perpFlowOf({ type: 'accountClassTransfer', usdc: '40', toPerp: true }, me)).toBe(40);
    expect(perpFlowOf({ type: 'accountClassTransfer', usdc: '40', toPerp: false }, me)).toBe(-40);
    expect(perpFlowOf({ type: 'internalTransfer', usdc: '10', user: '0xother', destination: me.toLowerCase(), fee: '0' }, me)).toBe(10);
    expect(perpFlowOf({ type: 'internalTransfer', usdc: '10', user: me, destination: '0xother', fee: '1' }, me)).toBe(-11);
    expect(perpFlowOf({ type: 'vaultDeposit', usdc: '75' }, me)).toBe(-75);
    expect(perpFlowOf({ type: 'vaultWithdraw', netWithdrawnUsd: '80' }, me)).toBe(80);
    expect(perpFlowOf({ type: 'spotTransfer', token: 'PURR', amount: '5' }, me)).toBe(0);
  });

  it('drops entries that do not move perp equity', () => {
    const flows = flowsFromLedger(
      [
        { time: 5, hash: '0x1', delta: { type: 'deposit', usdc: '10' } },
        { time: 6, hash: '0x2', delta: { type: 'spotTransfer', token: 'HYPE', amount: '1' } },
        { time: 7, hash: '0x3', delta: { type: 'withdraw', usdc: '4', fee: '1' } },
      ],
      me,
    );
    expect(flows).toEqual([
      { timeMs: 5, delta: 10, kind: 'deposit' },
      { timeMs: 7, delta: -5, kind: 'withdraw' },
    ]);
    expect(flowsFromLedger(null, me)).toEqual([]);
  });

  it('reads a window out of the portfolio response', () => {
    const raw = [
      ['perpWeek', { accountValueHistory: [[1, '1000'], [2, '1200']], pnlHistory: [[1, '0'], [2, '150']] }],
      ['perpDay', { accountValueHistory: [], pnlHistory: [] }],
    ];
    expect(windowFromPortfolio(raw, 'perpWeek')).toEqual({ pnlUsd: 150, pnlBps: 1500 });
    expect(windowFromPortfolio(raw, 'perpDay').pnlBps).toBeNull();
    expect(windowFromPortfolio(raw, 'perpMonth').pnlBps).toBeNull();
  });
});

describe('scoreAccount with MockHl', () => {
  it('only counts flows after the start snapshot', async () => {
    let now = 1000;
    const hl = new MockHl(() => now);
    const a = '0x0000000000000000000000000000000000000abc';
    hl.set(a, { accountValue: 500, netFlow: 500 }); // before the match: ignored
    now = 2000;
    const e0 = await hl.accountValue(a);
    now = 3000;
    hl.set(a, { accountValue: 880, netFlow: 300 });
    const r = await scoreAccount(hl, a, e0, 2000, 10, 4000);
    expect(r).toMatchObject({ e1: 880, pnl: 80, base: 800, pnlBps: 1000, noEquity: false });
  });
});
