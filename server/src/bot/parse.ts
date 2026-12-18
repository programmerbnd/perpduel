// Command and argument parsing. Pure and strict: bad input gets a clear error, never a guess.

export interface Command {
  cmd: string;
  args: string[];
  /** Everything after the command, untouched. */
  rest: string;
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const ok = <T>(value: T): Parsed<T> => ({ ok: true, value });
const bad = (error: string): Parsed<never> => ({ ok: false, error });

export const MIN_DURATION_SEC = 60;
export const MAX_DURATION_SEC = 30 * 86_400;
export const MAX_STAKE_USDC = 1_000_000n;

/** "/duel@PerpDuelBot @bob 25 10m" -> { cmd: "duel", args: ["@bob", "25", "10m"] }. Null if not a command. */
export function parseCommand(text: string, botUsername?: string): Command | null {
  const m = /^\/([a-zA-Z][a-zA-Z0-9_]*)(?:@([a-zA-Z0-9_]+))?(?:\s+([\s\S]*))?$/.exec(text.trim());
  if (!m) return null;
  if (m[2] && botUsername && m[2].toLowerCase() !== botUsername.toLowerCase()) return null;
  const rest = (m[3] ?? '').trim();
  return { cmd: m[1].toLowerCase(), args: rest ? rest.split(/\s+/) : [], rest };
}

const UNIT_SEC: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86_400 };

/** "10m", "1h", "24h", "7d" -> seconds, within what the Arena accepts. */
export function parseDuration(s: string | undefined): Parsed<number> {
  if (!s) return bad('Missing duration. Try 10m, 1h, 24h or 7d.');
  const m = /^(\d{1,6})(s|m|h|d)$/i.exec(s.trim());
  if (!m) return bad(`"${s}" is not a duration. Try 10m, 1h, 24h or 7d.`);
  const sec = Number(m[1]) * UNIT_SEC[m[2].toLowerCase()];
  if (sec < MIN_DURATION_SEC) return bad('Shortest match is 1m.');
  if (sec > MAX_DURATION_SEC) return bad('Longest match is 30d.');
  return ok(sec);
}

/** "25", "25.5", "$25" -> USDC base units (6 decimals). */
export function parseAmount(s: string | undefined, what = 'stake'): Parsed<bigint> {
  if (!s) return bad(`Missing ${what}. Amounts are in USDC, like 25 or 2.5.`);
  const m = /^\$?(\d{1,9})(?:\.(\d{1,6}))?$/.exec(s.trim());
  if (!m) return bad(`"${s}" is not an amount. Use USDC like 25 or 2.5.`);
  const units = BigInt(m[1]) * 1_000_000n + BigInt((m[2] ?? '').padEnd(6, '0') || '0');
  if (units <= 0n) return bad(`The ${what} has to be more than 0.`);
  if (units > MAX_STAKE_USDC * 1_000_000n) return bad(`The ${what} is capped at 1,000,000 USDC.`);
  return ok(units);
}

export function parseIntIn(s: string | undefined, min: number, max: number, what: string): Parsed<number> {
  if (!s || !/^\d{1,4}$/.test(s)) return bad(`"${s ?? ''}" is not a valid ${what}. Use a number from ${min} to ${max}.`);
  const n = Number(s);
  if (n < min || n > max) return bad(`The ${what} must be from ${min} to ${max}.`);
  return ok(n);
}

/** "@bob" -> "bob". Null when the token is not a mention. */
export function parseMention(s: string | undefined): string | null {
  const m = /^@([a-zA-Z0-9_]{3,32})$/.exec(s ?? '');
  return m ? m[1] : null;
}

/** Clan names on chain: 3-20 chars of a-z, 0-9 and underscore. Input is lowercased first. */
export function parseClanName(s: string | undefined): Parsed<string> {
  const name = (s ?? '').toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(name)) return bad('Clan names are 3 to 20 characters: a-z, 0-9 and underscore.');
  return ok(name);
}

export interface TournamentOpts {
  maxPlayers: number;
  top3: boolean;
  fund: bigint | null;
}

/** Trailing options of /tournament: [max] [top3] [fund <amount>], in any order. */
export function parseTournamentOpts(args: string[]): Parsed<TournamentOpts> {
  const out: TournamentOpts = { maxPlayers: 32, top3: false, fund: null };
  for (let i = 0; i < args.length; i++) {
    const a = args[i].toLowerCase();
    if (a === 'top3') out.top3 = true;
    else if (a === 'fund') {
      const amt = parseAmount(args[++i], 'fund amount');
      if (!amt.ok) return amt;
      out.fund = amt.value;
    } else if (/^\d+$/.test(a)) {
      const n = parseIntIn(a, 2, 32, 'player cap');
      if (!n.ok) return n;
      out.maxPlayers = n.value;
    } else return bad(`Did not understand "${args[i]}". Options: [max] [top3] [fund <amount>].`);
  }
  if (out.top3 && out.maxPlayers < 3) return bad('A top3 split needs at least 3 seats.');
  return ok(out);
}

export interface OpenTrade {
  coin: string;
  leverage: number;
  marginUsd: number;
}

/** /long and /short: <coin> <leverage> <margin>. */
export function parseOpenTrade(args: string[]): Parsed<OpenTrade> {
  const usage = 'Usage: /long <coin> <leverage> <margin>, like /long BTC 10 50';
  if (args.length !== 3) return bad(usage);
  if (!/^[a-zA-Z0-9]{1,12}$/.test(args[0])) return bad(`"${args[0]}" is not a coin. ${usage}`);
  const lev = /^(\d{1,3})x?$/i.exec(args[1]);
  if (!lev || Number(lev[1]) < 1 || Number(lev[1]) > 100) return bad('Leverage is a whole number from 1 to 100, like 10 or 10x.');
  const margin = /^\$?(\d{1,9}(?:\.\d{1,2})?)$/.exec(args[2]);
  if (!margin || Number(margin[1]) <= 0) return bad('Margin is a USD amount, like 50.');
  return ok({ coin: args[0], leverage: Number(lev[1]), marginUsd: Number(margin[1]) });
}

/** /close <coin> [pct]. */
export function parseCloseTrade(args: string[]): Parsed<{ coin: string; pct: number }> {
  const usage = 'Usage: /close <coin> [percent], like /close BTC 50';
  if (args.length < 1 || args.length > 2) return bad(usage);
  if (!/^[a-zA-Z0-9]{1,12}$/.test(args[0])) return bad(`"${args[0]}" is not a coin. ${usage}`);
  if (args.length === 1) return ok({ coin: args[0], pct: 100 });
  const m = /^(\d{1,3})%?$/.exec(args[1]);
  if (!m || Number(m[1]) < 1 || Number(m[1]) > 100) return bad('Percent is a whole number from 1 to 100.');
  return ok({ coin: args[0], pct: Number(m[1]) });
}
