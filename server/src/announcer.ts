import type { Boards } from './boards.js';
import { finalText, joinedText, liveText, nameOf, resultExtras, tapeText, type ResultLine, type TapeLine } from './bot/copy.js';
import type { ChainLayer } from './chain.js';
import type { MatchRow, Store } from './db.js';
import { h2hOf, holdsBelt } from './game/engine.js';
import { BADGE_BY_ID, REVENGE_WINDOW_SEC } from './game/rules.js';
import type { Game } from './game/service.js';
import { fmtUsdc } from './util/format.js';

export interface Transport {
  send(chatId: number, text: string): Promise<void>;
}

/**
 * Turns match events into chat posts. Posts go through the sqlite outbox so a restart
 * neither loses nor repeats them.
 */
export class Announcer {
  constructor(
    private store: Store,
    private boards: Boards,
    private chain: Pick<ChainLayer, 'now'>,
    private cfg: { webUrl: string },
    private log: (msg: string) => void = () => {},
    private game: Game | null = null,
  ) {}

  /** Tale of the tape for the start bell. Empty without the game layer. */
  private tape(m: MatchRow): string[] {
    const g = this.game;
    if (!g) return [];
    const players = this.store.players(m.id);
    if (players.length === 0) return [];
    const lines: TapeLine[] = players.map((p) => {
      const s = g.player(p.address);
      const ref = g.ref(p.address);
      return { address: p.address, username: ref.username, tier: ref.tier, rating: ref.rating, wins: s?.wins ?? 0, losses: s?.losses ?? 0, streak: s?.streak ?? 0, belt: holdsBelt(g.state, p.address), bounty: g.bountyOn(p.address) };
    });
    let h2h: { aWins: number; bWins: number; duels: number } | null = null;
    if (m.mode === 0 && players.length === 2) {
      const h = h2hOf(g.state, players[0].address, players[1].address);
      h2h = { aWins: h.wins, bWins: h.losses, duels: h.duels };
    }
    const out = tapeText(lines, h2h);
    const belt = g.beltOf(m.chat_id);
    if (belt && players.some((p) => p.address === belt.holder) && m.mode === 0 && players.length === 2 && BigInt(m.stake) >= 10_000_000n) {
      out.push('The Star is on the line.');
    }
    if (m.bounty_on && BigInt(m.bounty_amount ?? '0') > 0n) out.push(`Vault bounty in the pot: ${fmtUsdc(m.bounty_amount!)} USDC.`);
    return out;
  }

  /** Rating deltas, badges, belt and bounty news for a settled match. */
  private extras(m: MatchRow): string[] {
    const g = this.game;
    if (!g || m.state !== 'settled') return [];
    const rows: ResultLine[] = g.results(m.id).map((r) => ({
      address: r.address,
      username: this.store.userByAddress(r.address)?.username ?? null,
      rated: r.rated === 1,
      delta: r.delta,
      before: r.before,
      after: r.after,
      badges: r.badges,
      bounty: r.bounty ?? null,
    }));
    rows.sort((x, y) => y.delta - x.delta);
    const belt = this.store.matchEvents(m.id).find((e) => e.kind === 'belt')?.text ?? null;
    const out = resultExtras(rows, (id) => BADGE_BY_ID.get(id)?.name ?? id, belt);
    if (m.mode === 0 && m.max_players === 2 && m.draw !== 1 && m.chat_id !== null) {
      out.push(`Loser gets ${REVENGE_WINDOW_SEC / 60} minutes to run it back: /rematch`);
    }
    return out;
  }

  private clanNames(m: MatchRow): [string, string] {
    if (m.mode !== 1) return ['', ''];
    return [this.store.clan(m.clan_a)?.name ?? `clan ${m.clan_a}`, this.store.clan(m.clan_b)?.name ?? `clan ${m.clan_b}`];
  }

  /** Origin chat plus, for clan wars, both clans' bound groups. */
  private targets(m: MatchRow): number[] {
    const out = new Set<number>();
    if (m.chat_id !== null) out.add(m.chat_id);
    if (m.mode === 1) {
      for (const id of [m.clan_a, m.clan_b]) {
        const chat = this.store.clan(id)?.chat_id;
        if (chat !== null && chat !== undefined) out.add(chat);
      }
    }
    return [...out];
  }

  /** Called by the indexer inside its transaction. Sync on purpose. */
  joined(matchId: number, address: string, now: number): void {
    const m = this.store.match(matchId);
    if (!m || m.chat_id === null || m.state !== 'open' || now >= m.start_ts) return;
    const who = nameOf({ username: this.store.userByAddress(address)?.username ?? null, address });
    const text = joinedText(m, who, this.store.playerCount(matchId), this.cfg.webUrl);
    this.store.enqueue(m.chat_id, text);
    this.store.addMatchEvent(matchId, now, 'join', text.split('\n')[0], address);
  }

  /** The start bell with the tale of the tape. Live moments after that come from the LiveTracker. */
  async tick(): Promise<void> {
    const now = await this.chain.now();
    for (const m of this.store.openMatches()) {
      const targets = this.targets(m);
      try {
        if (now >= m.start_ts && !m.live_announced) {
          // Wait for the start snapshot so the first board has numbers; give up after 45 s.
          if (!m.snap_done && now < m.start_ts + 45) continue;
          if (now < m.end_ts) {
            this.boards.invalidate();
            const b = await this.boards.get(m.id);
            if (b) {
              const [a, c] = this.clanNames(m);
              const bell = liveText(b, a, c, this.cfg.webUrl);
              const tape = bell.startsWith('HIGH NOON') ? this.tape(m) : [];
              const text = tape.length ? `${bell}\n${tape.join('\n')}` : bell;
              for (const chat of targets) this.store.enqueue(chat, text);
              this.store.addMatchEvent(m.id, now, 'start', bell.split('\n')[0], null);
            }
          }
          this.store.setMatch(m.id, { live_announced: 1, last_board_ts: now });
        }
      } catch (e) {
        this.log(`announcer: match ${m.id}: ${(e as Error).message}`);
      }
    }
  }

  /** Final results for every finished match not announced yet. */
  async finals(): Promise<void> {
    for (const m of this.store.unannouncedFinals()) {
      // The result post carries rating changes, so it waits for the game engine.
      if (this.game && m.state === 'settled' && m.game_applied !== 1) continue;
      const targets = this.targets(m);
      if (targets.length > 0) {
        this.boards.invalidate();
        const b = await this.boards.get(m.id);
        if (!b) continue;
        const [a, c] = this.clanNames(m);
        const base = finalText(b, a, c, this.cfg.webUrl);
        const extras = this.extras(m);
        const text = extras.length ? `${base}\n${extras.join('\n')}` : base;
        this.store.tx(() => {
          for (const chat of targets) this.store.enqueue(chat, text);
          this.store.addMatchEvent(m.id, m.settled_ts ?? m.end_ts, 'result', base.split('\n')[0], null);
          this.store.setMatch(m.id, { final_announced: 1 });
        });
      } else {
        this.store.tx(() => {
          const label = m.state === 'voided' ? 'Match called off.' : 'Last shot.';
          this.store.addMatchEvent(m.id, m.settled_ts ?? m.end_ts, 'result', label, null);
          this.store.setMatch(m.id, { final_announced: 1 });
        });
      }
    }
  }
}

/** Drains the outbox through a transport. With no transport, posts are kept for GET /dev/outbox. */
export class OutboxPump {
  constructor(
    private store: Store,
    private transport: Transport | null,
    private log: (msg: string) => void = () => {},
  ) {}

  async tick(): Promise<void> {
    for (const row of this.store.pendingOutbox()) {
      if (!this.transport) {
        this.store.markOutbox(row.id, true);
        continue;
      }
      try {
        await this.transport.send(row.chat_id, row.text);
        this.store.markOutbox(row.id, true);
      } catch (e) {
        this.log(`outbox: chat ${row.chat_id}: ${(e as Error).message}`);
        this.store.markOutbox(row.id, false);
      }
    }
    this.store.pruneOutbox();
  }
}
