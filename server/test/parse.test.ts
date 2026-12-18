import { describe, expect, it } from 'vitest';
import {
  parseAmount,
  parseClanName,
  parseCloseTrade,
  parseCommand,
  parseDuration,
  parseIntIn,
  parseMention,
  parseOpenTrade,
  parseTournamentOpts,
} from '../src/bot/parse.js';

const val = <T>(p: { ok: true; value: T } | { ok: false; error: string }): T => {
  if (!p.ok) throw new Error(p.error);
  return p.value;
};

describe('parseCommand', () => {
  it('splits command and args', () => {
    expect(parseCommand('/duel @bob 25 10m')).toEqual({ cmd: 'duel', args: ['@bob', '25', '10m'], rest: '@bob 25 10m' });
    expect(parseCommand('  /HELP  ')).toEqual({ cmd: 'help', args: [], rest: '' });
  });
  it('handles the @bot suffix', () => {
    expect(parseCommand('/board@PerpDuelBot 3', 'perpduelbot')?.args).toEqual(['3']);
    expect(parseCommand('/board@OtherBot 3', 'perpduelbot')).toBeNull();
    expect(parseCommand('/board@AnyBot 3')?.cmd).toBe('board');
  });
  it('ignores things that are not commands', () => {
    for (const t of ['hello', '', '/', '/ duel', 'x /duel', '/123']) expect(parseCommand(t)).toBeNull();
  });
});

describe('parseDuration', () => {
  it('reads s, m, h and d', () => {
    expect(val(parseDuration('10m'))).toBe(600);
    expect(val(parseDuration('1h'))).toBe(3600);
    expect(val(parseDuration('24H'))).toBe(86_400);
    expect(val(parseDuration('7d'))).toBe(604_800);
    expect(val(parseDuration('90s'))).toBe(90);
    expect(val(parseDuration('30d'))).toBe(2_592_000);
  });
  it('rejects what the Arena would reject', () => {
    expect(parseDuration('59s').ok).toBe(false);
    expect(parseDuration('31d').ok).toBe(false);
    expect(parseDuration('0m').ok).toBe(false);
  });
  it('rejects junk', () => {
    for (const s of [undefined, '', '10', 'm', '1.5h', '-5m', '10 m', '1w', '1h30m', 'abc']) expect(parseDuration(s).ok).toBe(false);
  });
});

describe('parseAmount', () => {
  it('converts to 6 decimal base units', () => {
    expect(val(parseAmount('25'))).toBe(25_000_000n);
    expect(val(parseAmount('2.5'))).toBe(2_500_000n);
    expect(val(parseAmount('$10'))).toBe(10_000_000n);
    expect(val(parseAmount('0.000001'))).toBe(1n);
    expect(val(parseAmount('1000000'))).toBe(1_000_000_000_000n);
  });
  it('rejects zero, negatives, too many decimals, too much and junk', () => {
    for (const s of [undefined, '', '0', '0.0', '-5', '1.2345678', '1000001', '1e3', '5usdc', 'ten', '1,000', '.5', '5.']) {
      expect(parseAmount(s).ok, String(s)).toBe(false);
    }
  });
});

describe('small parsers', () => {
  it('parseIntIn', () => {
    expect(val(parseIntIn('8', 2, 32, 'cap'))).toBe(8);
    for (const s of ['1', '33', '8.5', '-2', 'x', undefined]) expect(parseIntIn(s, 2, 32, 'cap').ok).toBe(false);
  });
  it('parseMention', () => {
    expect(parseMention('@bob_99')).toBe('bob_99');
    for (const s of ['bob', '@', '@a', '@bad-name', undefined]) expect(parseMention(s)).toBeNull();
  });
  it('parseClanName lowercases and enforces the on-chain rule', () => {
    expect(val(parseClanName('Bears_01'))).toBe('bears_01');
    for (const s of ['ab', 'a'.repeat(21), 'bad name', 'bad-name', undefined]) expect(parseClanName(s).ok).toBe(false);
  });
  it('parseTournamentOpts', () => {
    expect(val(parseTournamentOpts([]))).toEqual({ maxPlayers: 32, top3: false, fund: null });
    expect(val(parseTournamentOpts(['16', 'top3']))).toEqual({ maxPlayers: 16, top3: true, fund: null });
    expect(val(parseTournamentOpts(['fund', '500', 'TOP3', '8']))).toEqual({ maxPlayers: 8, top3: true, fund: 500_000_000n });
    expect(parseTournamentOpts(['2', 'top3']).ok).toBe(false);
    expect(parseTournamentOpts(['fund']).ok).toBe(false);
    expect(parseTournamentOpts(['40']).ok).toBe(false);
    expect(parseTournamentOpts(['top4']).ok).toBe(false);
  });
  it('parseOpenTrade and parseCloseTrade', () => {
    expect(val(parseOpenTrade(['btc', '10x', '50']))).toEqual({ coin: 'btc', leverage: 10, marginUsd: 50 });
    expect(val(parseOpenTrade(['kPEPE', '3', '$12.5']))).toEqual({ coin: 'kPEPE', leverage: 3, marginUsd: 12.5 });
    for (const a of [[], ['BTC'], ['BTC', '0', '50'], ['BTC', '101', '50'], ['BTC', '2.5', '50'], ['BTC', '10', '0'], ['B-TC', '10', '50'], ['BTC', '10', '50', 'x']]) {
      expect(parseOpenTrade(a).ok, a.join(' ')).toBe(false);
    }
    expect(val(parseCloseTrade(['ETH']))).toEqual({ coin: 'ETH', pct: 100 });
    expect(val(parseCloseTrade(['ETH', '50%']))).toEqual({ coin: 'ETH', pct: 50 });
    for (const a of [[], ['ETH', '0'], ['ETH', '101'], ['ETH', 'half'], ['ETH', '50', 'x']]) expect(parseCloseTrade(a).ok).toBe(false);
  });
});
