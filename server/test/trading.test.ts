import { privateKeyToAccount } from 'viem/accounts';
import { describe, expect, it } from 'vitest';
import { Store } from '../src/db.js';
import { decryptSecret, encryptSecret } from '../src/trading/crypto.js';
import { OrderError, buildCloseOrder, buildOpenOrder, builderFee, maxFeeRate, type AssetInfo, type OrderParams } from '../src/trading/orders.js';
import { TradingService, type HlExchange, type OrderStatus } from '../src/trading/service.js';
import { loadConfig } from '../src/config.js';
import { ALICE } from './helpers.js';

const BTC: AssetInfo = { index: 0, name: 'BTC', szDecimals: 5, maxLeverage: 40 };
const DOGE: AssetInfo = { index: 12, name: 'DOGE', szDecimals: 0, maxLeverage: 10 };
const BUILDER = '0x00000000000000000000000000000000000B0B01';
const SECRET = 'unit-test-secret-not-real-0001';

describe('buildOpenOrder', () => {
  it('builds an IOC buy through the mid, sized as margin times leverage', () => {
    const o = buildOpenOrder({ asset: BTC, isBuy: true, leverage: 10, marginUsd: 50, mid: 60_000, builder: builderFee(BUILDER, 50) });
    expect(o).toEqual({
      orders: [{ a: 0, b: true, p: '63000', s: '0.00833', r: false, t: { limit: { tif: 'Ioc' } } }],
      grouping: 'na',
      builder: { b: BUILDER.toLowerCase(), f: 50 },
    });
  });

  it('prices a short below the mid and rounds size down', () => {
    const o = buildOpenOrder({ asset: DOGE, isBuy: false, leverage: 3, marginUsd: 20, mid: 0.123456 });
    expect(o.orders[0]).toMatchObject({ a: 12, b: false, p: '0.11728', s: '486', r: false });
    expect(o.builder).toBeUndefined();
  });

  it('keeps prices to 5 significant figures and the tick the asset allows', () => {
    const p = (mid: number, asset = BTC) => buildOpenOrder({ asset, isBuy: true, leverage: 1, marginUsd: 100_000, mid, slippage: 0 }).orders[0].p;
    expect(p(61_234.56)).toBe('61234'); // truncated to 5 significant figures
    expect(p(1.234567)).toBe('1.2'); // 6 - szDecimals(5) = 1 decimal
    expect(p(0.1234567, DOGE)).toBe('0.12345');
  });

  it('rejects orders Hyperliquid would reject', () => {
    const base = { asset: BTC, isBuy: true, leverage: 10, marginUsd: 50, mid: 60_000 };
    expect(() => buildOpenOrder({ ...base, leverage: 41 })).toThrow(/max leverage is 40x/);
    expect(() => buildOpenOrder({ ...base, leverage: 0 })).toThrow(OrderError);
    expect(() => buildOpenOrder({ ...base, leverage: 2.5 })).toThrow(OrderError);
    expect(() => buildOpenOrder({ ...base, marginUsd: 0 })).toThrow(OrderError);
    expect(() => buildOpenOrder({ ...base, marginUsd: 0.5, leverage: 10 })).toThrow(/10 USD minimum/);
    expect(() => buildOpenOrder({ ...base, mid: NaN })).toThrow(/No price/);
    expect(() => buildOpenOrder({ asset: { ...BTC, szDecimals: 0 }, isBuy: true, leverage: 1, marginUsd: 20, mid: 60_000 })).toThrow(/too small/);
  });
});

describe('buildCloseOrder', () => {
  it('sells a long reduce-only, in full by default', () => {
    const o = buildCloseOrder({ asset: BTC, szi: 0.12345, pct: 100, mid: 60_000 });
    expect(o.orders[0]).toEqual({ a: 0, b: false, p: '57000', s: '0.12345', r: true, t: { limit: { tif: 'Ioc' } } });
  });
  it('buys back part of a short', () => {
    const o = buildCloseOrder({ asset: DOGE, szi: -1001, pct: 50, mid: 0.2, builder: builderFee(BUILDER, 10) });
    expect(o.orders[0]).toMatchObject({ b: true, p: '0.21', s: '500', r: true });
    expect(o.builder).toEqual({ b: BUILDER.toLowerCase(), f: 10 });
  });
  it('rejects a flat position and a bad percent', () => {
    expect(() => buildCloseOrder({ asset: BTC, szi: 0, pct: 100, mid: 60_000 })).toThrow(/No open BTC position/);
    expect(() => buildCloseOrder({ asset: BTC, szi: 1, pct: 0, mid: 60_000 })).toThrow(OrderError);
    expect(() => buildCloseOrder({ asset: BTC, szi: 1, pct: 101, mid: 60_000 })).toThrow(OrderError);
  });
});

describe('builder fee', () => {
  it('is optional and capped', () => {
    expect(builderFee(null, 50)).toBeUndefined();
    expect(builderFee(BUILDER, 0)).toBeUndefined();
    expect(() => builderFee(BUILDER, 101)).toThrow(OrderError);
    expect(maxFeeRate(50)).toBe('0.05%');
    expect(maxFeeRate(100)).toBe('0.1%');
    expect(maxFeeRate(1)).toBe('0.001%');
  });
});

describe('agent key encryption', () => {
  it('round trips and never stores the key in the clear', () => {
    const key = '0x' + 'ab'.repeat(32);
    const blob = encryptSecret(key, SECRET);
    expect(blob.startsWith('v1.')).toBe(true);
    expect(blob).not.toContain('abab');
    expect(encryptSecret(key, SECRET)).not.toBe(blob); // fresh IV every time
    expect(decryptSecret(blob, SECRET)).toBe(key);
  });
  it('fails on the wrong secret, a tampered blob or a short secret', () => {
    const blob = encryptSecret('hello', SECRET);
    expect(() => decryptSecret(blob, SECRET + 'x')).toThrow();
    const parts = blob.split('.');
    parts[3] = Buffer.from('tampered').toString('base64url');
    expect(() => decryptSecret(parts.join('.'), SECRET)).toThrow();
    expect(() => encryptSecret('hello', 'short')).toThrow(/16 characters/);
  });
});

class FakeExchange implements HlExchange {
  orders: { key: string; params: OrderParams }[] = [];
  leverage: { key: string; asset: number; leverage: number }[] = [];
  approved = false;
  maxFee = 0;
  szi = 0;
  status: OrderStatus = { kind: 'filled', totalSz: '0.00833', avgPx: '60010' };
  async universe() {
    return [BTC, { index: 1, name: 'ETH', szDecimals: 4, maxLeverage: 25 }, { index: 7, name: 'kPEPE', szDecimals: 0, maxLeverage: 10 }];
  }
  async mids() {
    return { BTC: '60000', ETH: '3000', kPEPE: '0.02' };
  }
  async positionSize() {
    return this.szi;
  }
  async agentApproved() {
    return this.approved;
  }
  async maxBuilderFee() {
    return this.maxFee;
  }
  async updateLeverage(key: `0x${string}`, asset: number, leverage: number) {
    this.leverage.push({ key, asset, leverage });
  }
  async order(key: `0x${string}`, params: OrderParams) {
    this.orders.push({ key, params });
    return this.status;
  }
}

function service() {
  const store = new Store(':memory:');
  const ex = new FakeExchange();
  const svc = new TradingService(store, ex, { agentKeySecret: SECRET, builderAddress: BUILDER, builderFeeTenthsBps: 50, hlTestnet: true });
  return { store, ex, svc };
}

describe('TradingService', () => {
  it('creates one agent per address and stores its key encrypted', () => {
    const { store, svc } = service();
    const a = svc.getOrCreateAgent(ALICE);
    expect(a).toMatchObject({ agentName: 'PerpDuel', agentApproved: false, builderApproved: false, maxFeeRate: '0.05%', hyperliquidChain: 'Testnet' });
    expect(svc.getOrCreateAgent(ALICE).agentAddress).toBe(a.agentAddress);
    const row = store.agent(ALICE)!;
    expect(row.enc_key).toMatch(/^v1\./);
    const key = decryptSecret(row.enc_key, SECRET) as `0x${string}`;
    expect(privateKeyToAccount(key).address.toLowerCase()).toBe(a.agentAddress);
  });

  it('refuses to trade until Hyperliquid shows both approvals', async () => {
    const { ex, svc } = service();
    expect(await svc.open(ALICE, { coin: 'BTC', isBuy: true, leverage: 10, marginUsd: 50 })).toMatchObject({ ok: false, needsSetup: true });
    svc.getOrCreateAgent(ALICE);
    ex.approved = true;
    ex.maxFee = 10; // approved less than we charge
    expect(await svc.confirm(ALICE)).toMatchObject({ agentApproved: true, builderApproved: false });
    expect(await svc.open(ALICE, { coin: 'BTC', isBuy: true, leverage: 10, marginUsd: 50 })).toMatchObject({ ok: false, needsSetup: true });
    expect(ex.orders).toEqual([]);
    ex.maxFee = 50;
    expect(await svc.confirm(ALICE)).toMatchObject({ agentApproved: true, builderApproved: true });
  });

  async function ready() {
    const s = service();
    s.svc.getOrCreateAgent(ALICE);
    s.ex.approved = true;
    s.ex.maxFee = 100;
    await s.svc.confirm(ALICE);
    return s;
  }

  it('opens with the agent key, sets leverage first and attaches the builder code', async () => {
    const { store, ex, svc } = await ready();
    const r = await svc.open(ALICE, { coin: 'btc', isBuy: true, leverage: 10, marginUsd: 50 });
    expect(r).toEqual({ ok: true, text: 'Long BTC 10x filled: 0.00833 at 60010.' });
    const key = decryptSecret(store.agent(ALICE)!.enc_key, SECRET);
    expect(ex.leverage).toEqual([{ key, asset: 0, leverage: 10 }]);
    expect(ex.orders).toEqual([
      {
        key,
        params: {
          orders: [{ a: 0, b: true, p: '63000', s: '0.00833', r: false, t: { limit: { tif: 'Ioc' } } }],
          grouping: 'na',
          builder: { b: BUILDER.toLowerCase(), f: 50 },
        },
      },
    ]);
  });

  it('resolves coin names case-insensitively and reports bad ones', async () => {
    const { ex, svc } = await ready();
    await svc.open(ALICE, { coin: 'KPEPE', isBuy: false, leverage: 2, marginUsd: 10 });
    expect(ex.orders[0].params.orders[0]).toMatchObject({ a: 7, b: false, s: '1000', p: '0.019' });
    expect(await svc.open(ALICE, { coin: 'NOPE', isBuy: true, leverage: 2, marginUsd: 10 })).toEqual({ ok: false, text: 'NOPE is not a Hyperliquid perp' });
    expect(await svc.open(ALICE, { coin: 'ETH', isBuy: true, leverage: 26, marginUsd: 10 })).toEqual({ ok: false, text: 'ETH max leverage is 25x' });
    expect(ex.orders.length).toBe(1);
  });

  it('closes reduce-only against the live position', async () => {
    const { ex, svc } = await ready();
    expect(await svc.close(ALICE, { coin: 'ETH', pct: 100 })).toEqual({ ok: false, text: 'No open ETH position' });
    ex.szi = -1.5;
    ex.status = { kind: 'filled', totalSz: '0.75', avgPx: '3001' };
    expect(await svc.close(ALICE, { coin: 'ETH', pct: 50 })).toEqual({ ok: true, text: 'Closed 50% of ETH: 0.75 at 3001.' });
    expect(ex.orders[0].params.orders[0]).toEqual({ a: 1, b: true, p: '3150', s: '0.75', r: true, t: { limit: { tif: 'Ioc' } } });
    expect(ex.leverage).toEqual([]);
  });

  it('passes Hyperliquid rejections through', async () => {
    const { ex, svc } = await ready();
    ex.status = { kind: 'error', message: 'Insufficient margin' };
    expect(await svc.open(ALICE, { coin: 'BTC', isBuy: true, leverage: 10, marginUsd: 50 })).toEqual({ ok: false, text: 'Hyperliquid said no: Insufficient margin' });
  });
});

describe('config', () => {
  it('keeps trading off by default and demands a secret to turn it on', () => {
    expect(loadConfig({}).tradingEnabled).toBe(false);
    expect(loadConfig({}).port).toBe(8790);
    expect(() => loadConfig({ TRADING_ENABLED: '1' })).toThrow(/AGENT_KEY_SECRET/);
    expect(() => loadConfig({ TRADING_ENABLED: '1', AGENT_KEY_SECRET: SECRET, BUILDER_FEE_TENTHS_BPS: '500' })).toThrow(/0\.\.100/);
    expect(loadConfig({ TRADING_ENABLED: '1', AGENT_KEY_SECRET: SECRET, ADMIN_TG_IDS: '1, 22,x' })).toMatchObject({ tradingEnabled: true, adminTgIds: [1, 22] });
  });
});
