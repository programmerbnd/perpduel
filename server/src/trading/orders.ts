// Order construction for the in-bot trading path. Pure: no network, no keys.
import { formatPrice, formatSize } from '@nktkas/hyperliquid/utils';

export interface AssetInfo {
  /** Index in Hyperliquid's perp universe. */
  index: number;
  name: string;
  szDecimals: number;
  maxLeverage: number;
}

export interface BuilderFee {
  /** Builder address, lowercase. */
  b: `0x${string}`;
  /** Fee in tenths of a basis point. */
  f: number;
}

export interface OrderParams {
  orders: {
    a: number;
    b: boolean;
    p: string;
    s: string;
    r: boolean;
    t: { limit: { tif: 'Ioc' } };
  }[];
  grouping: 'na';
  builder?: BuilderFee;
}

/** Market orders are IOC limits this far through the mid. */
export const DEFAULT_SLIPPAGE = 0.05;
/** Hyperliquid rejects orders under 10 USD notional. */
export const MIN_NOTIONAL_USD = 10;

export class OrderError extends Error {}

export function builderFee(address: string | null, tenthsBps: number): BuilderFee | undefined {
  if (!address || tenthsBps <= 0) return undefined;
  if (!Number.isInteger(tenthsBps) || tenthsBps > 100) throw new OrderError('Builder fee must be 1..100 tenths of a bp');
  return { b: address.toLowerCase() as `0x${string}`, f: tenthsBps };
}

/** "0.05%" style string that approveBuilderFee expects, from tenths of a bp. */
export function maxFeeRate(tenthsBps: number): string {
  return `${(tenthsBps / 1000).toFixed(3).replace(/0+$/, '').replace(/\.$/, '')}%`;
}

function limitPrice(mid: number, isBuy: boolean, szDecimals: number, slippage: number): string {
  return formatPrice(mid * (isBuy ? 1 + slippage : 1 - slippage), szDecimals, 'perp');
}

function floorSize(size: number, szDecimals: number): string {
  const f = 10 ** szDecimals;
  const floored = Math.floor(size * f + 1e-9) / f;
  if (!(floored > 0)) throw new OrderError('Size is too small for this market');
  return formatSize(floored.toFixed(szDecimals), szDecimals);
}

/** /long and /short: margin times leverage of notional, as an IOC limit through the mid. */
export function buildOpenOrder(p: {
  asset: AssetInfo;
  isBuy: boolean;
  leverage: number;
  marginUsd: number;
  mid: number;
  builder?: BuilderFee;
  slippage?: number;
}): OrderParams {
  const { asset, isBuy, leverage, marginUsd, mid } = p;
  if (!Number.isInteger(leverage) || leverage < 1) throw new OrderError('Leverage must be a whole number, 1 or more');
  if (leverage > asset.maxLeverage) throw new OrderError(`${asset.name} max leverage is ${asset.maxLeverage}x`);
  if (!(marginUsd > 0) || !Number.isFinite(marginUsd)) throw new OrderError('Margin must be more than 0');
  if (!(mid > 0) || !Number.isFinite(mid)) throw new OrderError(`No price for ${asset.name}`);
  const notional = marginUsd * leverage;
  if (notional < MIN_NOTIONAL_USD) throw new OrderError(`Order is under the ${MIN_NOTIONAL_USD} USD minimum`);
  const s = floorSize(notional / mid, asset.szDecimals);
  if (Number(s) * mid < MIN_NOTIONAL_USD) throw new OrderError(`Order is under the ${MIN_NOTIONAL_USD} USD minimum`);
  return {
    orders: [
      {
        a: asset.index,
        b: isBuy,
        p: limitPrice(mid, isBuy, asset.szDecimals, p.slippage ?? DEFAULT_SLIPPAGE),
        s,
        r: false,
        t: { limit: { tif: 'Ioc' } },
      },
    ],
    grouping: 'na',
    ...(p.builder ? { builder: p.builder } : {}),
  };
}

/** /close: reduce-only IOC against the open position. pct of 100 closes it all. */
export function buildCloseOrder(p: {
  asset: AssetInfo;
  /** Signed position size: positive long, negative short. */
  szi: number;
  pct: number;
  mid: number;
  builder?: BuilderFee;
  slippage?: number;
}): OrderParams {
  const { asset, szi, pct, mid } = p;
  if (!szi || !Number.isFinite(szi)) throw new OrderError(`No open ${asset.name} position`);
  if (!(pct > 0) || pct > 100) throw new OrderError('Percent must be between 1 and 100');
  if (!(mid > 0) || !Number.isFinite(mid)) throw new OrderError(`No price for ${asset.name}`);
  const isBuy = szi < 0; // buy back a short, sell a long
  const abs = Math.abs(szi);
  const s = pct >= 100 ? formatSize(abs.toFixed(asset.szDecimals), asset.szDecimals) : floorSize((abs * pct) / 100, asset.szDecimals);
  return {
    orders: [
      {
        a: asset.index,
        b: isBuy,
        p: limitPrice(mid, isBuy, asset.szDecimals, p.slippage ?? DEFAULT_SLIPPAGE),
        s,
        r: true,
        t: { limit: { tif: 'Ioc' } },
      },
    ],
    grouping: 'na',
    ...(p.builder ? { builder: p.builder } : {}),
  };
}
