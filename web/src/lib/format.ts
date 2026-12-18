/** Shown wherever a value is not known. Never a made-up number. */
export const DASH = '-';

export function shortAddr(a: string): string {
  return a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a;
}

/** Telegram username when linked, otherwise a truncated address. */
export function who(p: { address: string; username?: string | null }): string {
  return p.username ? `@${p.username}` : shortAddr(p.address);
}

function group(n: bigint): string {
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** USDC base units (6 decimals) to a display string, e.g. "1,250" or "12.50". */
export function usdc(base: string | bigint | null | undefined): string {
  if (base === null || base === undefined || base === '') return DASH;
  let v: bigint;
  try {
    v = typeof base === 'bigint' ? base : BigInt(base);
  } catch {
    return DASH;
  }
  const neg = v < 0n;
  if (neg) v = -v;
  const whole = v / 1_000_000n;
  const cents = (v % 1_000_000n) / 10_000n;
  const out = cents === 0n ? group(whole) : `${group(whole)}.${cents.toString().padStart(2, '0')}`;
  return neg ? `-${out}` : out;
}

/** A USD decimal string such as "1520.35" to "$1,520". */
export function usd(v: string | null | undefined): string {
  if (v === null || v === undefined || v === '') return DASH;
  const n = Number(v);
  if (!Number.isFinite(n)) return DASH;
  return `$${group(BigInt(Math.round(n)))}`;
}

/** Basis points to a signed percent, e.g. 342 to "+3.42%". */
export function pnl(bps: number | null | undefined): string {
  if (bps === null || bps === undefined || !Number.isFinite(bps)) return DASH;
  const sign = bps > 0 ? '+' : bps < 0 ? '-' : '';
  return `${sign}${(Math.abs(bps) / 100).toFixed(2)}%`;
}

export function pnlTone(bps: number | null | undefined): 'up' | 'down' | 'flat' {
  if (bps === null || bps === undefined || bps === 0) return 'flat';
  return bps > 0 ? 'up' : 'down';
}

export function bpsPct(bps: number): string {
  const v = bps / 100;
  return `${Number.isInteger(v) ? v : v.toFixed(2)}%`;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Seconds to a clock face: "07:42", "04:11:09" or "2D 04:11:09". */
export function clock(secs: number): string {
  const s = Math.max(0, Math.floor(secs));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (d > 0) return `${d}D ${pad(h)}:${pad(m)}:${pad(r)}`;
  if (h > 0) return `${pad(h)}:${pad(m)}:${pad(r)}`;
  return `${pad(m)}:${pad(r)}`;
}

/** A match length such as "15m", "1h", "24h" or "7d". */
export function span(secs: number): string {
  if (secs % 86400 === 0 && secs >= 2 * 86400) return `${secs / 86400}d`;
  if (secs % 3600 === 0) return `${secs / 3600}h`;
  if (secs >= 3600) return `${Math.floor(secs / 3600)}h ${Math.round((secs % 3600) / 60)}m`;
  return `${Math.max(1, Math.round(secs / 60))}m`;
}

export function ago(ts: number, now: number): string {
  const s = Math.max(0, now - ts);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function dateTime(ts: number): string {
  return new Date(ts * 1000).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
