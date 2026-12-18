const USDC_DECIMALS = 6;

/** USDC base units to a short human string: 25000000n -> "25", 1500000n -> "1.5". */
export function fmtUsdc(units: bigint | string): string {
  const v = BigInt(units);
  const neg = v < 0n;
  const abs = neg ? -v : v;
  const whole = abs / 1_000_000n;
  const frac = (abs % 1_000_000n).toString().padStart(USDC_DECIMALS, '0').slice(0, 2).replace(/0+$/, '');
  const w = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${neg ? '-' : ''}${w}${frac ? '.' + frac : ''}`;
}

/** Plain USD number to a short string: 1520.349 -> "1,520.35". */
export function fmtUsd(n: number): string {
  if (!Number.isFinite(n)) return '-';
  const abs = Math.abs(n);
  const s = abs.toLocaleString('en-US', { minimumFractionDigits: abs < 1000 ? 2 : 0, maximumFractionDigits: abs < 1000 ? 2 : 0 });
  return `${n < 0 ? '-' : ''}$${s}`;
}

/** Basis points to a signed percent: 342 -> "+3.42%". */
export function fmtBps(bps: number | null | undefined): string {
  if (bps === null || bps === undefined || !Number.isFinite(bps)) return '-';
  const pct = bps / 100;
  return `${pct > 0 ? '+' : ''}${pct.toFixed(2)}%`;
}

export function fmtDuration(sec: number): string {
  if (sec <= 0) return '0s';
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const parts: string[] = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  if (s && !d && !h) parts.push(`${s}s`);
  return parts.slice(0, 2).join(' ') || '0s';
}

export function shortAddr(a: string): string {
  return `${a.slice(0, 6)}..${a.slice(-4)}`;
}

export function lower(a: string): string {
  return a.toLowerCase();
}
