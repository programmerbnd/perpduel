import { DatabaseSync } from 'node:sqlite';

export type MatchFormat = 'duel' | 'room' | 'tournament' | 'clanwar';
export type DbState = 'open' | 'settled' | 'voided';

export interface MatchRow {
  id: number;
  creator: string;
  mode: number; // 0 ffa, 1 team
  state: DbState;
  max_players: number;
  start_ts: number;
  end_ts: number;
  stake: string;
  fee_bps: number;
  clan_a: number;
  clan_b: number;
  payout_bps: string; // json number[]
  bonus: string;
  chat_id: number | null;
  format: MatchFormat | null;
  created_by: number | null;
  snap_done: number;
  posted: number;
  posted_at: number | null;
  settle_sent: number;
  late_end: number;
  void_reason: string | null;
  draw: number;
  prize: string | null;
  fee: string | null;
  winning_side: number | null;
  avg_a: number | null;
  avg_b: number | null;
  settled_ts: number | null;
  settle_tx: string | null;
  live_announced: number;
  last_board_ts: number;
  final_announced: number;
  /** 1 once the game engine has applied (or skipped) this finished match. */
  game_applied: number;
  /** Duel this one is a revenge rematch of. */
  rematch_of: number | null;
  /** Automatic vault event that created this match: sparring, fnf, clansunday, finale. */
  event_kind: string | null;
  /** 0 not decided yet, 1 funded, 2 ran unfunded. */
  event_funded: number;
  bounty_on: string | null;
  bounty_amount: string | null;
  bounty_checked: number;
  /** JSON state of the live-moment tracker. */
  live_state: string | null;
}

export interface StatRow {
  match_id: number;
  address: string;
  peak_lev: number | null;
  liquidated: number;
  fills: number | null;
  linked: number | null;
  /** JSON [ts, pnlBps][] */
  series: string;
  last_sample_ts: number;
}

export interface MatchEventRow {
  id: number;
  match_id: number;
  ts: number;
  kind: string;
  text: string;
  address: string | null;
}

export interface GameResultRow {
  match_id: number;
  address: string;
  rated: number;
  delta: number;
  before: number;
  after: number;
  xp: number;
  ts: number;
  /** JSON: format, rank, pnlBps, badges, result. */
  data: string;
}

export interface SweepRow {
  id: number;
  key: string;
  ts: number;
  amount: string;
  source: string;
  tx: string | null;
}

export interface OutflowRow {
  id: number;
  ts: number;
  kind: string;
  amount: string;
  match_id: number | null;
  chat_id: number | null;
  address: string | null;
  tx: string | null;
}

export interface PlayerRow {
  match_id: number;
  address: string;
  side: number;
  seq: number;
  e0: number | null;
  e0_ms: number | null;
  late_snapshot: number;
  e1: number | null;
  pnl_bps: number | null;
  no_equity: number;
  rank: number | null;
}

export interface ClanRow {
  id: number;
  name: string;
  leader: string;
  open: number;
  members: number;
  wins: number;
  losses: number;
  draws: number;
  chat_id: number | null;
}

export interface UserRow {
  tg_id: number;
  username: string | null;
  address: string | null;
  linked_at: number | null;
}

export interface VaultEventRow {
  id: number;
  kind: 'funded' | 'deposited' | 'fees';
  amount: string;
  match_id: number | null;
  source: string | null;
  sender: string | null;
  ts: number;
  tx_hash: string | null;
}

export interface AgentRow {
  address: string;
  agent_address: string;
  enc_key: string;
  agent_approved: number;
  builder_approved: number;
  created_at: number;
}

export interface OutboxRow {
  id: number;
  chat_id: number;
  text: string;
  sent: number;
  attempts: number;
  created_at: number;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS matches (
  id INTEGER PRIMARY KEY,
  creator TEXT NOT NULL DEFAULT '',
  mode INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'open',
  max_players INTEGER NOT NULL DEFAULT 0,
  start_ts INTEGER NOT NULL DEFAULT 0,
  end_ts INTEGER NOT NULL DEFAULT 0,
  stake TEXT NOT NULL DEFAULT '0',
  fee_bps INTEGER NOT NULL DEFAULT -1,
  clan_a INTEGER NOT NULL DEFAULT 0,
  clan_b INTEGER NOT NULL DEFAULT 0,
  payout_bps TEXT NOT NULL DEFAULT '[]',
  bonus TEXT NOT NULL DEFAULT '0',
  chat_id INTEGER,
  format TEXT,
  created_by INTEGER,
  snap_done INTEGER NOT NULL DEFAULT 0,
  posted INTEGER NOT NULL DEFAULT 0,
  posted_at INTEGER,
  settle_sent INTEGER NOT NULL DEFAULT 0,
  late_end INTEGER NOT NULL DEFAULT 0,
  void_reason TEXT,
  draw INTEGER NOT NULL DEFAULT 0,
  prize TEXT,
  fee TEXT,
  winning_side INTEGER,
  avg_a INTEGER,
  avg_b INTEGER,
  settled_ts INTEGER,
  settle_tx TEXT,
  live_announced INTEGER NOT NULL DEFAULT 0,
  last_board_ts INTEGER NOT NULL DEFAULT 0,
  final_announced INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS matches_state ON matches(state);
CREATE INDEX IF NOT EXISTS matches_chat ON matches(chat_id);

CREATE TABLE IF NOT EXISTS players (
  match_id INTEGER NOT NULL,
  address TEXT NOT NULL,
  side INTEGER NOT NULL DEFAULT 1,
  seq INTEGER NOT NULL DEFAULT 0,
  e0 REAL,
  e0_ms INTEGER,
  late_snapshot INTEGER NOT NULL DEFAULT 0,
  e1 REAL,
  pnl_bps INTEGER,
  no_equity INTEGER NOT NULL DEFAULT 0,
  rank INTEGER,
  PRIMARY KEY (match_id, address)
);
CREATE INDEX IF NOT EXISTS players_address ON players(address);

CREATE TABLE IF NOT EXISTS credits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id INTEGER NOT NULL,
  address TEXT NOT NULL,
  amount TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS credits_match ON credits(match_id);

CREATE TABLE IF NOT EXISTS clans (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  leader TEXT NOT NULL,
  open INTEGER NOT NULL DEFAULT 0,
  members INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  draws INTEGER NOT NULL DEFAULT 0,
  chat_id INTEGER
);
CREATE TABLE IF NOT EXISTS clan_members (
  clan_id INTEGER NOT NULL,
  address TEXT NOT NULL PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS users (
  tg_id INTEGER PRIMARY KEY,
  username TEXT,
  address TEXT,
  linked_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS users_address ON users(address) WHERE address IS NOT NULL;

CREATE TABLE IF NOT EXISTS link_codes (
  code TEXT PRIMARY KEY,
  tg_id INTEGER NOT NULL,
  created_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS chats (
  chat_id INTEGER PRIMARY KEY,
  type TEXT NOT NULL,
  feed_on INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS chat_members (
  chat_id INTEGER NOT NULL,
  tg_id INTEGER NOT NULL,
  PRIMARY KEY (chat_id, tg_id)
);

CREATE TABLE IF NOT EXISTS vault_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  amount TEXT NOT NULL,
  match_id INTEGER,
  source TEXT,
  sender TEXT,
  ts INTEGER NOT NULL,
  tx_hash TEXT
);

CREATE TABLE IF NOT EXISTS agents (
  address TEXT PRIMARY KEY,
  agent_address TEXT NOT NULL,
  enc_key TEXT NOT NULL,
  agent_approved INTEGER NOT NULL DEFAULT 0,
  builder_approved INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS feed_positions (
  address TEXT NOT NULL,
  coin TEXT NOT NULL,
  szi REAL NOT NULL,
  entry_px REAL NOT NULL,
  PRIMARY KEY (address, coin)
);
CREATE TABLE IF NOT EXISTS feed_seen (address TEXT PRIMARY KEY, seen_ms INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id INTEGER NOT NULL,
  text TEXT NOT NULL,
  sent INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS match_stats (
  match_id INTEGER NOT NULL,
  address TEXT NOT NULL,
  peak_lev REAL,
  liquidated INTEGER NOT NULL DEFAULT 0,
  fills INTEGER,
  linked INTEGER,
  series TEXT NOT NULL DEFAULT '[]',
  last_sample_ts INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (match_id, address)
);
CREATE TABLE IF NOT EXISTS match_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id INTEGER NOT NULL,
  ts INTEGER NOT NULL,
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  address TEXT
);
CREATE INDEX IF NOT EXISTS match_events_match ON match_events(match_id);

CREATE TABLE IF NOT EXISTS game_state (
  kind TEXT NOT NULL,
  key TEXT NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (kind, key)
);
CREATE TABLE IF NOT EXISTS game_results (
  match_id INTEGER NOT NULL,
  address TEXT NOT NULL,
  rated INTEGER NOT NULL,
  delta INTEGER NOT NULL,
  before INTEGER NOT NULL,
  after INTEGER NOT NULL,
  xp INTEGER NOT NULL,
  ts INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (match_id, address)
);
CREATE INDEX IF NOT EXISTS game_results_address ON game_results(address);

CREATE TABLE IF NOT EXISTS sweeps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL UNIQUE,
  ts INTEGER NOT NULL,
  amount TEXT NOT NULL,
  source TEXT NOT NULL,
  tx TEXT
);
CREATE TABLE IF NOT EXISTS auto_outflows (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  kind TEXT NOT NULL,
  amount TEXT NOT NULL,
  match_id INTEGER,
  chat_id INTEGER,
  address TEXT,
  tx TEXT
);
CREATE INDEX IF NOT EXISTS auto_outflows_ts ON auto_outflows(ts);

CREATE INDEX IF NOT EXISTS clan_members_clan ON clan_members(clan_id);
CREATE INDEX IF NOT EXISTS outbox_sent ON outbox(sent);
CREATE INDEX IF NOT EXISTS matches_clan_a ON matches(clan_a);
CREATE INDEX IF NOT EXISTS matches_clan_b ON matches(clan_b);
`;

/** Columns added after the first release. CREATE TABLE IF NOT EXISTS does not add them to an old file. */
const COLUMNS: [table: string, column: string, decl: string][] = [
  ['matches', 'game_applied', 'INTEGER NOT NULL DEFAULT 0'],
  ['matches', 'rematch_of', 'INTEGER'],
  ['matches', 'event_kind', 'TEXT'],
  ['matches', 'event_funded', 'INTEGER NOT NULL DEFAULT 0'],
  ['matches', 'bounty_on', 'TEXT'],
  ['matches', 'bounty_amount', 'TEXT'],
  ['matches', 'bounty_checked', 'INTEGER NOT NULL DEFAULT 0'],
  ['matches', 'live_state', 'TEXT'],
  ['chats', 'events_on', 'INTEGER NOT NULL DEFAULT 0'],
  ['chats', 'title', 'TEXT'],
];

type Param = string | number | bigint | null;

/** All sqlite access. Synchronous on purpose: every write is one small statement or one transaction. */
export class Store {
  readonly db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    if (path !== ':memory:') this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.db.exec(SCHEMA);
    for (const [table, column, decl] of COLUMNS) {
      const have = this.db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
      if (!have.some((c) => c.name === column)) this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${decl}`);
    }
  }

  close(): void {
    this.db.close();
  }

  private get<T>(sql: string, ...p: Param[]): T | undefined {
    return this.db.prepare(sql).get(...p) as T | undefined;
  }
  private all<T>(sql: string, ...p: Param[]): T[] {
    return this.db.prepare(sql).all(...p) as T[];
  }
  private run(sql: string, ...p: Param[]): void {
    this.db.prepare(sql).run(...p);
  }

  /** Runs fn inside one transaction. Nested calls join the outer one. */
  private depth = 0;
  tx<T>(fn: () => T): T {
    if (this.depth > 0) return fn();
    this.db.exec('BEGIN IMMEDIATE');
    this.depth++;
    try {
      const out = fn();
      this.db.exec('COMMIT');
      return out;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    } finally {
      this.depth--;
    }
  }

  // ------------------------------------------------------------------ kv
  kvGet(key: string): string | null {
    return this.get<{ value: string }>('SELECT value FROM kv WHERE key = ?', key)?.value ?? null;
  }
  kvSet(key: string, value: string): void {
    this.run('INSERT INTO kv(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
  }

  // ------------------------------------------------------------- matches
  /** From the MatchCreated log. Never touches bot or scorer columns. */
  upsertMatchChain(m: {
    id: number;
    creator: string;
    mode: number;
    maxPlayers: number;
    startTs: number;
    endTs: number;
    stake: string;
    feeBps?: number;
    clanA: number;
    clanB: number;
    payoutBps: number[];
  }): void {
    this.run(
      `INSERT INTO matches(id, creator, mode, max_players, start_ts, end_ts, stake, fee_bps, clan_a, clan_b, payout_bps)
       VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET creator = excluded.creator, mode = excluded.mode, max_players = excluded.max_players,
         start_ts = excluded.start_ts, end_ts = excluded.end_ts, stake = excluded.stake,
         fee_bps = CASE WHEN excluded.fee_bps >= 0 THEN excluded.fee_bps ELSE matches.fee_bps END,
         clan_a = excluded.clan_a, clan_b = excluded.clan_b, payout_bps = excluded.payout_bps`,
      m.id,
      m.creator.toLowerCase(),
      m.mode,
      m.maxPlayers,
      m.startTs,
      m.endTs,
      m.stake,
      m.feeBps ?? -1,
      m.clanA,
      m.clanB,
      JSON.stringify(m.payoutBps),
    );
  }

  /** Bot side of a match: which chat it came from and what the bot called it. */
  setMatchOrigin(id: number, chatId: number, format: MatchFormat, createdBy: number): void {
    this.run(
      `INSERT INTO matches(id, chat_id, format, created_by) VALUES(?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET chat_id = excluded.chat_id, format = excluded.format, created_by = excluded.created_by`,
      id,
      chatId,
      format,
      createdBy,
    );
  }

  match(id: number): MatchRow | undefined {
    return this.get<MatchRow>('SELECT * FROM matches WHERE id = ? AND creator != ?', id, '');
  }
  matchesByState(states: DbState[]): MatchRow[] {
    const q = states.map(() => '?').join(',');
    return this.all<MatchRow>(`SELECT * FROM matches WHERE creator != '' AND state IN (${q}) ORDER BY id DESC`, ...states);
  }
  openMatches(): MatchRow[] {
    return this.all<MatchRow>(`SELECT * FROM matches WHERE creator != '' AND state = 'open' ORDER BY id ASC`);
  }
  matchesForChat(chatId: number, limit = 20): MatchRow[] {
    return this.all<MatchRow>(
      `SELECT * FROM matches WHERE creator != '' AND chat_id = ? ORDER BY id DESC LIMIT ?`,
      chatId,
      limit,
    );
  }
  matchesForClan(clanId: number): MatchRow[] {
    return this.all<MatchRow>(
      `SELECT * FROM matches WHERE creator != '' AND mode = 1 AND (clan_a = ? OR clan_b = ?) ORDER BY id DESC LIMIT 50`,
      clanId,
      clanId,
    );
  }
  matchesForAddress(address: string): MatchRow[] {
    return this.all<MatchRow>(
      `SELECT m.* FROM matches m JOIN players p ON p.match_id = m.id
       WHERE m.creator != '' AND p.address = ? ORDER BY m.id DESC LIMIT 100`,
      address.toLowerCase(),
    );
  }
  matchesMissingFee(): number[] {
    return this.all<{ id: number }>(`SELECT id FROM matches WHERE creator != '' AND fee_bps < 0 LIMIT 50`).map((r) => r.id);
  }
  unannouncedFinals(): MatchRow[] {
    return this.all<MatchRow>(
      `SELECT * FROM matches WHERE creator != '' AND state != 'open' AND final_announced = 0 ORDER BY id ASC`,
    );
  }
  setMatch(id: number, patch: Partial<Omit<MatchRow, 'id'>>): void {
    const keys = Object.keys(patch) as (keyof typeof patch)[];
    if (keys.length === 0) return;
    const sets = keys.map((k) => `${k} = ?`).join(', ');
    this.run(`UPDATE matches SET ${sets} WHERE id = ?`, ...keys.map((k) => patch[k] as Param), id);
  }
  addBonus(id: number, amount: bigint): void {
    const row = this.get<{ bonus: string }>('SELECT bonus FROM matches WHERE id = ?', id);
    this.run('UPDATE matches SET bonus = ? WHERE id = ?', (BigInt(row?.bonus ?? '0') + amount).toString(), id);
  }

  // ------------------------------------------------------------- players
  addPlayer(matchId: number, address: string, side: number): void {
    const a = address.toLowerCase();
    const seq = this.get<{ n: number }>('SELECT COALESCE(MAX(seq), 0) + 1 AS n FROM players WHERE match_id = ?', matchId)!.n;
    this.run(
      `INSERT INTO players(match_id, address, side, seq) VALUES(?, ?, ?, ?)
       ON CONFLICT(match_id, address) DO UPDATE SET side = excluded.side`,
      matchId,
      a,
      side,
      seq,
    );
  }
  removePlayer(matchId: number, address: string): void {
    this.run('DELETE FROM players WHERE match_id = ? AND address = ?', matchId, address.toLowerCase());
  }
  players(matchId: number): PlayerRow[] {
    return this.all<PlayerRow>('SELECT * FROM players WHERE match_id = ? ORDER BY seq ASC', matchId);
  }
  player(matchId: number, address: string): PlayerRow | undefined {
    return this.get<PlayerRow>('SELECT * FROM players WHERE match_id = ? AND address = ?', matchId, address.toLowerCase());
  }
  playerCount(matchId: number): number {
    return this.get<{ n: number }>('SELECT COUNT(*) AS n FROM players WHERE match_id = ?', matchId)!.n;
  }
  setPlayer(matchId: number, address: string, patch: Partial<Omit<PlayerRow, 'match_id' | 'address'>>): void {
    const keys = Object.keys(patch) as (keyof typeof patch)[];
    if (keys.length === 0) return;
    const sets = keys.map((k) => `${k} = ?`).join(', ');
    this.run(
      `UPDATE players SET ${sets} WHERE match_id = ? AND address = ?`,
      ...keys.map((k) => patch[k] as Param),
      matchId,
      address.toLowerCase(),
    );
  }

  // ------------------------------------------------------------- credits
  addCredit(matchId: number, address: string, amount: bigint): void {
    this.run('INSERT INTO credits(match_id, address, amount) VALUES(?, ?, ?)', matchId, address.toLowerCase(), amount.toString());
  }
  /** Total credited per address for one match. */
  credits(matchId: number): Map<string, bigint> {
    const out = new Map<string, bigint>();
    for (const r of this.all<{ address: string; amount: string }>('SELECT address, amount FROM credits WHERE match_id = ?', matchId)) {
      out.set(r.address, (out.get(r.address) ?? 0n) + BigInt(r.amount));
    }
    return out;
  }

  // --------------------------------------------------------------- clans
  upsertClan(c: { id: number; name: string; leader: string; open: boolean }): void {
    this.run(
      `INSERT INTO clans(id, name, leader, open) VALUES(?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, leader = excluded.leader, open = excluded.open`,
      c.id,
      c.name,
      c.leader.toLowerCase(),
      c.open ? 1 : 0,
    );
  }
  clan(id: number): ClanRow | undefined {
    return this.get<ClanRow>('SELECT * FROM clans WHERE id = ?', id);
  }
  clanByName(name: string): ClanRow | undefined {
    return this.get<ClanRow>('SELECT * FROM clans WHERE name = ? AND members > 0', name.toLowerCase());
  }
  /** Clans that still have members, best record first. */
  clans(): ClanRow[] {
    return this.all<ClanRow>('SELECT * FROM clans WHERE members > 0 ORDER BY wins DESC, losses ASC, id ASC');
  }
  setClan(id: number, patch: Partial<Omit<ClanRow, 'id'>>): void {
    const keys = Object.keys(patch) as (keyof typeof patch)[];
    if (keys.length === 0) return;
    const sets = keys.map((k) => `${k} = ?`).join(', ');
    this.run(`UPDATE clans SET ${sets} WHERE id = ?`, ...keys.map((k) => patch[k] as Param), id);
  }
  addClanMember(clanId: number, address: string): void {
    this.run(
      'INSERT INTO clan_members(clan_id, address) VALUES(?, ?) ON CONFLICT(address) DO UPDATE SET clan_id = excluded.clan_id',
      clanId,
      address.toLowerCase(),
    );
    this.syncClanCount(clanId);
  }
  removeClanMember(clanId: number, address: string): void {
    this.run('DELETE FROM clan_members WHERE clan_id = ? AND address = ?', clanId, address.toLowerCase());
    this.syncClanCount(clanId);
  }
  private syncClanCount(clanId: number): void {
    this.run('UPDATE clans SET members = (SELECT COUNT(*) FROM clan_members WHERE clan_id = ?) WHERE id = ?', clanId, clanId);
  }
  clanMembers(clanId: number): string[] {
    return this.all<{ address: string }>('SELECT address FROM clan_members WHERE clan_id = ? ORDER BY rowid ASC', clanId).map(
      (r) => r.address,
    );
  }
  clanOfAddress(address: string): ClanRow | undefined {
    return this.get<ClanRow>(
      'SELECT c.* FROM clans c JOIN clan_members m ON m.clan_id = c.id WHERE m.address = ?',
      address.toLowerCase(),
    );
  }
  bumpClanResult(clanId: number, result: number): void {
    const col = result === 1 ? 'wins' : result === 0 ? 'losses' : 'draws';
    this.run(`UPDATE clans SET ${col} = ${col} + 1 WHERE id = ?`, clanId);
  }
  /** One group per clan, one clan per group. */
  bindClanChat(clanId: number, chatId: number): void {
    this.tx(() => {
      this.run('UPDATE clans SET chat_id = NULL WHERE chat_id = ?', chatId);
      this.run('UPDATE clans SET chat_id = ? WHERE id = ?', chatId, clanId);
    });
  }

  // --------------------------------------------------------------- users
  /** Remember a Telegram user so @mentions can be resolved later. */
  seeUser(tgId: number, username: string | null | undefined): void {
    this.run(
      `INSERT INTO users(tg_id, username) VALUES(?, ?)
       ON CONFLICT(tg_id) DO UPDATE SET username = COALESCE(excluded.username, users.username)`,
      tgId,
      username ? username.replace(/^@/, '') : null,
    );
  }
  user(tgId: number): UserRow | undefined {
    return this.get<UserRow>('SELECT * FROM users WHERE tg_id = ?', tgId);
  }
  userByUsername(username: string): UserRow | undefined {
    return this.get<UserRow>('SELECT * FROM users WHERE username = ? COLLATE NOCASE', username.replace(/^@/, ''));
  }
  userByAddress(address: string): UserRow | undefined {
    return this.get<UserRow>('SELECT * FROM users WHERE address = ?', address.toLowerCase());
  }
  linkedUsers(): UserRow[] {
    return this.all<UserRow>('SELECT * FROM users WHERE address IS NOT NULL');
  }
  /** One address per user, one user per address. Linking again replaces both sides. */
  linkUser(tgId: number, address: string, username?: string | null): void {
    const a = address.toLowerCase();
    this.tx(() => {
      this.run('UPDATE users SET address = NULL, linked_at = NULL WHERE address = ? AND tg_id != ?', a, tgId);
      this.seeUser(tgId, username ?? null);
      this.run('UPDATE users SET address = ?, linked_at = ? WHERE tg_id = ?', a, Date.now(), tgId);
    });
  }
  usernamesFor(addresses: string[]): Map<string, string | null> {
    const out = new Map<string, string | null>();
    for (const a of addresses) out.set(a.toLowerCase(), this.userByAddress(a)?.username ?? null);
    return out;
  }

  // ---------------------------------------------------------- link codes
  saveLinkCode(code: string, tgId: number): void {
    code = code.toUpperCase();
    this.tx(() => {
      this.run('DELETE FROM link_codes WHERE tg_id = ?', tgId);
      this.run('INSERT INTO link_codes(code, tg_id, created_ms) VALUES(?, ?, ?)', code, tgId, Date.now());
    });
  }
  linkCode(code: string): { code: string; tg_id: number; created_ms: number } | undefined {
    return this.get('SELECT * FROM link_codes WHERE code = ? COLLATE NOCASE', code);
  }
  deleteLinkCode(code: string): void {
    this.run('DELETE FROM link_codes WHERE code = ? COLLATE NOCASE', code);
  }

  // --------------------------------------------------------------- chats
  seeChat(chatId: number, type: string, tgId: number): void {
    this.run('INSERT INTO chats(chat_id, type) VALUES(?, ?) ON CONFLICT(chat_id) DO UPDATE SET type = excluded.type', chatId, type);
    if (type === 'group') this.run('INSERT OR IGNORE INTO chat_members(chat_id, tg_id) VALUES(?, ?)', chatId, tgId);
  }
  setFeed(chatId: number, on: boolean): void {
    this.run('UPDATE chats SET feed_on = ? WHERE chat_id = ?', on ? 1 : 0, chatId);
  }
  feedOn(chatId: number): boolean {
    return (this.get<{ feed_on: number }>('SELECT feed_on FROM chats WHERE chat_id = ?', chatId)?.feed_on ?? 0) === 1;
  }
  /** Linked members of a group. */
  chatLinkedMembers(chatId: number): UserRow[] {
    return this.all<UserRow>(
      `SELECT u.* FROM users u JOIN chat_members c ON c.tg_id = u.tg_id
       WHERE c.chat_id = ? AND u.address IS NOT NULL`,
      chatId,
    );
  }
  /** (chat, user) pairs the trade feed should watch. */
  feedTargets(): { chat_id: number; address: string; username: string | null }[] {
    return this.all(
      `SELECT c.chat_id AS chat_id, u.address AS address, u.username AS username
       FROM chats c JOIN chat_members m ON m.chat_id = c.chat_id JOIN users u ON u.tg_id = m.tg_id
       WHERE c.feed_on = 1 AND u.address IS NOT NULL`,
    );
  }

  // ---------------------------------------------------------------- feed
  feedPositions(address: string): { coin: string; szi: number; entry_px: number }[] {
    return this.all('SELECT coin, szi, entry_px FROM feed_positions WHERE address = ?', address.toLowerCase());
  }
  feedSeenMs(address: string): number | null {
    return this.get<{ seen_ms: number }>('SELECT seen_ms FROM feed_seen WHERE address = ?', address.toLowerCase())?.seen_ms ?? null;
  }
  saveFeedPositions(address: string, positions: { coin: string; szi: number; entryPx: number }[]): void {
    const a = address.toLowerCase();
    this.tx(() => {
      this.run('DELETE FROM feed_positions WHERE address = ?', a);
      for (const p of positions) {
        this.run('INSERT INTO feed_positions(address, coin, szi, entry_px) VALUES(?, ?, ?, ?)', a, p.coin, p.szi, p.entryPx);
      }
      this.run(
        'INSERT INTO feed_seen(address, seen_ms) VALUES(?, ?) ON CONFLICT(address) DO UPDATE SET seen_ms = excluded.seen_ms',
        a,
        Date.now(),
      );
    });
  }

  // --------------------------------------------------------------- vault
  addVaultEvent(e: Omit<VaultEventRow, 'id'>): void {
    this.run(
      'INSERT INTO vault_events(kind, amount, match_id, source, sender, ts, tx_hash) VALUES(?, ?, ?, ?, ?, ?, ?)',
      e.kind,
      e.amount,
      e.match_id,
      e.source,
      e.sender,
      e.ts,
      e.tx_hash,
    );
  }
  vaultEvents(limit = 25): VaultEventRow[] {
    return this.all<VaultEventRow>('SELECT * FROM vault_events ORDER BY id DESC LIMIT ?', limit);
  }

  // -------------------------------------------------------------- agents
  agent(address: string): AgentRow | undefined {
    return this.get<AgentRow>('SELECT * FROM agents WHERE address = ?', address.toLowerCase());
  }
  saveAgent(address: string, agentAddress: string, encKey: string): void {
    this.run(
      'INSERT INTO agents(address, agent_address, enc_key, created_at) VALUES(?, ?, ?, ?)',
      address.toLowerCase(),
      agentAddress.toLowerCase(),
      encKey,
      Date.now(),
    );
  }
  /** Swaps in a fresh agent when the stored key can no longer be decrypted. Approvals start over. */
  replaceAgent(address: string, agentAddress: string, encKey: string): void {
    this.run(
      `INSERT INTO agents(address, agent_address, enc_key, created_at) VALUES(?, ?, ?, ?)
       ON CONFLICT(address) DO UPDATE SET agent_address = excluded.agent_address, enc_key = excluded.enc_key,
         agent_approved = 0, builder_approved = 0, created_at = excluded.created_at`,
      address.toLowerCase(),
      agentAddress.toLowerCase(),
      encKey,
      Date.now(),
    );
  }
  setAgentFlags(address: string, agentApproved: boolean, builderApproved: boolean): void {
    this.run(
      'UPDATE agents SET agent_approved = ?, builder_approved = ? WHERE address = ?',
      agentApproved ? 1 : 0,
      builderApproved ? 1 : 0,
      address.toLowerCase(),
    );
  }

  // -------------------------------------------------------------- outbox
  enqueue(chatId: number, text: string): void {
    this.run('INSERT INTO outbox(chat_id, text, created_at) VALUES(?, ?, ?)', chatId, text, Date.now());
  }
  pendingOutbox(limit = 20): OutboxRow[] {
    return this.all<OutboxRow>('SELECT * FROM outbox WHERE sent = 0 ORDER BY id ASC LIMIT ?', limit);
  }
  markOutbox(id: number, sent: boolean): void {
    if (sent) this.run('UPDATE outbox SET sent = 1 WHERE id = ?', id);
    else this.run('UPDATE outbox SET attempts = attempts + 1, sent = CASE WHEN attempts >= 4 THEN 2 ELSE 0 END WHERE id = ?', id);
  }
  recentOutbox(chatId: number | null, limit = 50): OutboxRow[] {
    return chatId === null
      ? this.all<OutboxRow>('SELECT * FROM outbox ORDER BY id DESC LIMIT ?', limit)
      : this.all<OutboxRow>('SELECT * FROM outbox WHERE chat_id = ? ORDER BY id DESC LIMIT ?', chatId, limit);
  }
  pruneOutbox(keep = 2000): void {
    this.run('DELETE FROM outbox WHERE sent != 0 AND id <= (SELECT MAX(id) FROM outbox) - ?', keep);
  }
  // ---------------------------------------------------------------- game
  /** Finished matches the game engine has not looked at yet, in the order they must be applied. */
  unappliedFinished(): MatchRow[] {
    return this.all<MatchRow>(
      `SELECT * FROM matches WHERE creator != '' AND state != 'open' AND game_applied = 0
       ORDER BY COALESCE(settled_ts, end_ts) ASC, id ASC`,
    );
  }
  settledCount(): number {
    return this.get<{ n: number }>(`SELECT COUNT(*) AS n FROM matches WHERE creator != '' AND state = 'settled'`)!.n;
  }
  resetGame(): void {
    this.tx(() => {
      this.run('DELETE FROM game_state');
      this.run('DELETE FROM game_results');
      this.run(`DELETE FROM match_events WHERE kind IN ('belt')`);
      this.run('UPDATE matches SET game_applied = 0');
    });
  }
  gameRows(kind: string): { key: string; data: string }[] {
    return this.all('SELECT key, data FROM game_state WHERE kind = ?', kind);
  }
  gameCount(): number {
    return this.get<{ n: number }>('SELECT COUNT(*) AS n FROM game_state')!.n;
  }
  gamePut(kind: string, key: string, data: unknown): void {
    this.run(
      'INSERT INTO game_state(kind, key, data) VALUES(?, ?, ?) ON CONFLICT(kind, key) DO UPDATE SET data = excluded.data',
      kind,
      key,
      JSON.stringify(data),
    );
  }
  putGameResult(r: GameResultRow): void {
    this.run(
      `INSERT INTO game_results(match_id, address, rated, delta, before, after, xp, ts, data) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(match_id, address) DO UPDATE SET rated = excluded.rated, delta = excluded.delta, before = excluded.before,
         after = excluded.after, xp = excluded.xp, ts = excluded.ts, data = excluded.data`,
      r.match_id,
      r.address,
      r.rated,
      r.delta,
      r.before,
      r.after,
      r.xp,
      r.ts,
      r.data,
    );
  }
  gameResults(matchId: number): GameResultRow[] {
    return this.all<GameResultRow>('SELECT * FROM game_results WHERE match_id = ?', matchId);
  }
  gameResultsFor(address: string, limit = 20): GameResultRow[] {
    return this.all<GameResultRow>(
      'SELECT * FROM game_results WHERE address = ? ORDER BY ts DESC, match_id DESC LIMIT ?',
      address.toLowerCase(),
      limit,
    );
  }
  /** USDC credited to this address by matches that settled with a winner. */
  totalWon(address: string): bigint {
    const a = address.toLowerCase();
    let sum = 0n;
    for (const r of this.all<{ amount: string; stake: string }>(
      `SELECT c.amount AS amount, m.stake AS stake FROM credits c JOIN matches m ON m.id = c.match_id
       JOIN players p ON p.match_id = c.match_id AND p.address = c.address
       WHERE c.address = ? AND m.state = 'settled' AND m.draw = 0`,
      a,
    )) {
      sum += BigInt(r.amount);
    }
    return sum;
  }

  // --------------------------------------------------------- match stats
  stat(matchId: number, address: string): StatRow | undefined {
    return this.get<StatRow>('SELECT * FROM match_stats WHERE match_id = ? AND address = ?', matchId, address.toLowerCase());
  }
  stats(matchId: number): StatRow[] {
    return this.all<StatRow>('SELECT * FROM match_stats WHERE match_id = ?', matchId);
  }
  setStat(matchId: number, address: string, patch: Partial<Omit<StatRow, 'match_id' | 'address'>>): void {
    const a = address.toLowerCase();
    this.run('INSERT OR IGNORE INTO match_stats(match_id, address) VALUES(?, ?)', matchId, a);
    const keys = Object.keys(patch) as (keyof typeof patch)[];
    if (keys.length === 0) return;
    const sets = keys.map((k) => `${k} = ?`).join(', ');
    this.run(`UPDATE match_stats SET ${sets} WHERE match_id = ? AND address = ?`, ...keys.map((k) => patch[k] as Param), matchId, a);
  }

  // -------------------------------------------------------- match events
  addMatchEvent(matchId: number, ts: number, kind: string, text: string, address: string | null = null): void {
    this.run(
      'INSERT INTO match_events(match_id, ts, kind, text, address) VALUES(?, ?, ?, ?, ?)',
      matchId,
      ts,
      kind,
      text,
      address ? address.toLowerCase() : null,
    );
  }
  matchEvents(matchId: number): MatchEventRow[] {
    return this.all<MatchEventRow>('SELECT * FROM match_events WHERE match_id = ? ORDER BY ts ASC, id ASC', matchId);
  }

  // ------------------------------------------------------ events, groups
  setEvents(chatId: number, on: boolean): void {
    this.run('UPDATE chats SET events_on = ? WHERE chat_id = ?', on ? 1 : 0, chatId);
  }
  eventsOn(chatId: number): boolean {
    return (this.get<{ events_on: number }>('SELECT events_on FROM chats WHERE chat_id = ?', chatId)?.events_on ?? 0) === 1;
  }
  eventChats(): number[] {
    return this.all<{ chat_id: number }>(`SELECT chat_id FROM chats WHERE events_on = 1 AND type = 'group' ORDER BY chat_id`).map(
      (r) => r.chat_id,
    );
  }
  setChatTitle(chatId: number, title: string): void {
    this.run('UPDATE chats SET title = ? WHERE chat_id = ?', title.slice(0, 120), chatId);
  }
  chatTitle(chatId: number): string | null {
    return this.get<{ title: string | null }>('SELECT title FROM chats WHERE chat_id = ?', chatId)?.title ?? null;
  }
  eventMatch(chatId: number | null, kind: string, startTs: number): MatchRow | undefined {
    return chatId === null
      ? this.get<MatchRow>('SELECT * FROM matches WHERE chat_id IS NULL AND event_kind = ? AND start_ts = ?', kind, startTs)
      : this.get<MatchRow>('SELECT * FROM matches WHERE chat_id = ? AND event_kind = ? AND start_ts = ?', chatId, kind, startTs);
  }
  /** Marks a match as an automatic event before its MatchCreated log is indexed. */
  setMatchEvent(id: number, chatId: number | null, format: MatchFormat, kind: string): void {
    this.run(
      `INSERT INTO matches(id, chat_id, format, event_kind) VALUES(?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET chat_id = excluded.chat_id, format = excluded.format, event_kind = excluded.event_kind`,
      id,
      chatId,
      format,
      kind,
    );
  }
  /** Sets bot-side columns on a match whose MatchCreated log may not be indexed yet. */
  setMatchExtra(id: number, patch: Partial<Pick<MatchRow, 'rematch_of' | 'event_kind'>>): void {
    this.run('INSERT OR IGNORE INTO matches(id) VALUES(?)', id);
    this.setMatch(id, patch);
  }
  rematchOf(id: number): MatchRow | undefined {
    return this.get<MatchRow>('SELECT * FROM matches WHERE rematch_of = ? ORDER BY id DESC', id);
  }
  openEventMatches(): MatchRow[] {
    return this.all<MatchRow>(`SELECT * FROM matches WHERE creator != '' AND state = 'open' AND event_kind IS NOT NULL ORDER BY start_ts ASC`);
  }

  // ------------------------------------------------------------ flywheel
  /** Idempotent on key: logging the same sweep twice keeps one row. */
  addSweep(s: Omit<SweepRow, 'id'>): void {
    this.run('INSERT OR IGNORE INTO sweeps(key, ts, amount, source, tx) VALUES(?, ?, ?, ?, ?)', s.key, s.ts, s.amount, s.source, s.tx);
  }
  sweeps(limit = 20): SweepRow[] {
    return this.all<SweepRow>('SELECT * FROM sweeps ORDER BY id DESC LIMIT ?', limit);
  }
  addOutflow(o: Omit<OutflowRow, 'id'>): void {
    this.run(
      'INSERT INTO auto_outflows(ts, kind, amount, match_id, chat_id, address, tx) VALUES(?, ?, ?, ?, ?, ?, ?)',
      o.ts,
      o.kind,
      o.amount,
      o.match_id,
      o.chat_id,
      o.address ? o.address.toLowerCase() : null,
      o.tx,
    );
  }
  outflowsSince(ts: number): OutflowRow[] {
    return this.all<OutflowRow>('SELECT * FROM auto_outflows WHERE ts > ? ORDER BY id ASC', ts);
  }
}
