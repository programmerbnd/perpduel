import { formatOf } from './boards.js';
import { SCORING_NOTE, bountyPaidText, matchLabel, nameOf } from './bot/copy.js';
import type { OutflowBudget } from './budget.js';
import { revertName, type ChainLayer } from './chain.js';
import type { MatchFormat, MatchRow, Store } from './db.js';
import { BOUNTY_RATING_GAP, DAY, EVENTS, START_RATING, bountyPrice, eventBonus, nextEventStart, type EventKind } from './game/rules.js';
import type { Game } from './game/service.js';
import { fmtDuration, fmtUsdc } from './util/format.js';

export interface EventsConfig {
  eventsEnabled: boolean;
  eventLeadMin: number;
  webUrl: string;
}

/** Sponsor this close to the start bell: "match start minus one tick". */
export const FUND_LEAD_SEC = 15;
/** Do not open an event with less than this left to join. */
const MIN_JOIN_SEC = 120;
const MIN_FUNDED_PLAYERS = 4;
const CLAN_SUNDAY_PER_SIDE = 5;
const FINALE_SEATS = 8;
const FINALE_MIN_RATED = 10;
const SCHEDULED: Exclude<EventKind, 'finale'>[] = ['sparring', 'fnf', 'clansunday'];
const FORMAT: Record<EventKind, MatchFormat> = { sparring: 'room', fnf: 'tournament', clansunday: 'clanwar', finale: 'tournament' };

export interface Upcoming {
  kind: EventKind;
  name: string;
  startTs: number;
  matchId: number | null;
  bonus: string;
}

/**
 * Automatic vault spending: scheduled events per group, the Season Finale and streak bounties.
 * Every payout goes through the OutflowBudget. Each step is at-most-once: a marker is written
 * before the transaction, so a crash can skip a payout but never repeat one.
 */
export class EventScheduler {
  private operatorOk: { at: number; ok: boolean } | null = null;

  constructor(
    private store: Store,
    private chain: ChainLayer,
    private game: Game,
    private budget: OutflowBudget,
    private cfg: EventsConfig,
    private log: (msg: string) => void = () => {},
  ) {}

  async tick(): Promise<void> {
    if (!this.cfg.eventsEnabled || !this.chain.hasOperator()) return;
    const now = await this.chain.now();
    if (!(await this.canFund())) return;
    for (const step of [() => this.create(now), () => this.finale(now), () => this.fund(now), () => this.bounties(now)]) {
      try {
        await step();
      } catch (e) {
        this.log(`events: ${(e as Error).message}`);
      }
    }
  }

  /** The operator must be a vault operator, or fund() reverts. Checked once a minute. */
  private async canFund(): Promise<boolean> {
    const hit = this.operatorOk;
    if (hit && Date.now() - hit.at < 60_000) return hit.ok;
    const ok = await this.chain.isVaultOperator(this.chain.operatorAddress()!);
    if (!ok && hit?.ok !== false) this.log('events: the operator wallet is not a vault operator, automatic events are paused');
    this.operatorOk = { at: Date.now(), ok };
    return ok;
  }

  /** Runs a guarded on-chain step once. The marker stays set unless the chain refused cleanly. */
  private async once<T>(key: string, fn: () => Promise<T>): Promise<T | null> {
    if (this.store.kvGet(key)) return null;
    this.store.kvSet(key, 'pending');
    try {
      return await fn();
    } catch (e) {
      if (revertName(e)) this.store.kvSet(key, 'refused');
      throw e;
    }
  }

  // ----------------------------------------------------------- creation

  private async create(now: number): Promise<void> {
    const lead = this.cfg.eventLeadMin * 60;
    for (const chat of this.store.eventChats()) {
      for (const kind of SCHEDULED) {
        const startTs = nextEventStart(kind, now);
        if (startTs - now > lead || startTs - now < MIN_JOIN_SEC) continue;
        const key = `event.${chat}.${kind}.${startTs}`;
        if (this.store.kvGet(key)) continue;
        try {
          await this.createOne(chat, kind, startTs, key, now);
        } catch (e) {
          this.log(`events: ${kind} for chat ${chat}: ${(e as Error).message}`);
        }
      }
    }
  }

  /** Top two clans by clan Elo that have linked members in the group. */
  clanPair(chat: number): [number, number] | null {
    const ids = new Set<number>();
    for (const u of this.store.chatLinkedMembers(chat)) {
      const c = this.store.clanOfAddress(u.address!);
      if (c) ids.add(c.id);
    }
    const ranked = [...ids].sort((x, y) => this.game.clanRating(y) - this.game.clanRating(x) || x - y);
    return ranked.length >= 2 ? [ranked[0], ranked[1]] : null;
  }

  private async createOne(chat: number, kind: Exclude<EventKind, 'finale'>, startTs: number, key: string, now: number): Promise<void> {
    const ev = EVENTS[kind];
    let pair: [number, number] | null = null;
    if (kind === 'clansunday') {
      pair = this.clanPair(chat);
      if (!pair) {
        this.store.kvSet(key, 'skipped');
        return;
      }
    }
    const made = await this.once(key, () =>
      pair
        ? this.chain.createClanWar({ stake: ev.stake, startTs, duration: ev.duration, perSide: CLAN_SUNDAY_PER_SIDE, clanA: pair[0], clanB: pair[1] })
        : this.chain.createFFA({ stake: ev.stake, startTs, duration: ev.duration, maxPlayers: 32, payoutBps: ev.payoutBps }),
    );
    if (!made) return;
    const id = made.matchId;
    this.store.tx(() => {
      this.store.setMatchEvent(id, chat, FORMAT[kind], kind);
      this.store.kvSet(key, String(id));
      const who = pair ? `${this.store.clan(pair[0])?.name ?? 'clan ' + pair[0]} vs ${this.store.clan(pair[1])?.name ?? 'clan ' + pair[1]}. ` : '';
      const pay = kind === 'fnf' ? 'Top 3 get paid: 60 / 30 / 10.' : pair ? 'Best average PnL takes the pot.' : 'Winner takes all.';
      this.store.enqueue(
        chat,
        [
          `${ev.name.toUpperCase()} is on the schedule. ${who}${fmtUsdc(ev.stake)} USDC to get in, ${fmtDuration(ev.duration)} of trading. ${pay}`,
          `The prize vault adds a bonus at high noon if at least ${MIN_FUNDED_PLAYERS} gunslingers are in. Under that it runs on stakes alone.`,
          `High noon in ${fmtDuration(startTs - now)}. Stake before then:`,
          `${this.cfg.webUrl}/m/${id}`,
          SCORING_NOTE,
        ].join('\n'),
      );
    });
    this.log(`events: created ${kind} match ${id} for chat ${chat}, start ${startTs}`);
  }

  // ------------------------------------------------------------- finale

  finaleMatchId(season: number): number | null {
    const raw = this.store.kvGet(`finale.${season}`);
    return raw && /^\d+$/.test(raw) ? Number(raw) : null;
  }

  /** Top 8 by rating among players with at least 10 rated matches. */
  finaleInvites(): string[] {
    return [...this.game.state.players.values()]
      .filter((p) => p.rated >= FINALE_MIN_RATED)
      .sort((x, y) => y.rating - x.rating || y.rated - x.rated || (x.address < y.address ? -1 : 1))
      .slice(0, FINALE_SEATS)
      .map((p) => p.address);
  }

  private async finale(now: number): Promise<void> {
    if (this.game.state.meta.season1Start === null) return;
    const season = this.game.season(now);
    const startTs = season.endTs - DAY;
    if (startTs - now > this.cfg.eventLeadMin * 60 || startTs - now < MIN_JOIN_SEC) return;
    const key = `finale.${season.number}`;
    if (this.store.kvGet(key)) return;
    const invites = this.finaleInvites();
    if (invites.length < 2) {
      this.store.kvSet(key, 'skipped');
      return;
    }
    const ev = EVENTS.finale;
    const made = await this.once(key, () => this.chain.createFFA({ stake: ev.stake, startTs, duration: ev.duration, maxPlayers: FINALE_SEATS, payoutBps: ev.payoutBps }));
    if (!made) return;
    const id = made.matchId;
    this.store.tx(() => {
      this.store.setMatchEvent(id, null, 'tournament', 'finale');
      this.store.kvSet(key, String(id));
      const text = [
        `SEASON ${season.number} FINALE. You made the top 8. 24 hours, ${fmtUsdc(ev.stake)} USDC to enter, top 3 paid 50 / 30 / 20.`,
        `The prize vault sponsors the pot at high noon if at least ${MIN_FUNDED_PLAYERS} of you show.`,
        `${this.cfg.webUrl}/m/${id}`,
        SCORING_NOTE,
      ].join('\n');
      for (const a of invites) {
        const u = this.store.userByAddress(a);
        if (u) this.store.enqueue(u.tg_id, text);
      }
      for (const chat of this.store.eventChats()) {
        this.store.enqueue(chat, `SEASON ${season.number} FINALE is set. The top 8 on the ladder have their invites.\n${this.cfg.webUrl}/m/${id}`);
      }
    });
    this.log(`events: created the season ${season.number} finale, match ${id}`);
  }

  // ------------------------------------------------------------ funding

  private async fund(now: number): Promise<void> {
    for (const m of this.store.openEventMatches()) {
      if (m.event_funded !== 0 || now < m.start_ts - FUND_LEAD_SEC) continue;
      const kind = m.event_kind as EventKind;
      if (!(kind in EVENTS)) continue;
      const joined = this.store.playerCount(m.id);
      if (now >= m.end_ts || (joined < MIN_FUNDED_PLAYERS && now >= m.start_ts)) {
        this.store.setMatch(m.id, { event_funded: 2 });
        continue;
      }
      if (joined < MIN_FUNDED_PLAYERS) continue; // seats can still fill until the bell
      const vault = (await this.chain.vaultStats()).balance;
      const grant = this.budget.grant({ kind, want: eventBonus(kind, vault), vault, now, chatId: m.chat_id });
      if (grant.amount <= 0n) {
        this.store.setMatch(m.id, { event_funded: 2 });
        this.log(`events: match ${m.id} runs unfunded: ${grant.reason}`);
        continue;
      }
      this.store.setMatch(m.id, { event_funded: 2 }); // flipped to 1 only once the money has moved
      const tx = await this.chain.fundFromVault(m.id, grant.amount);
      this.store.tx(() => {
        this.budget.record({ kind, amount: grant.amount, now, matchId: m.id, chatId: m.chat_id, tx });
        this.store.setMatch(m.id, { event_funded: 1 });
        const text = `The prize vault drops ${fmtUsdc(grant.amount)} USDC into ${matchLabel(m)}. ${EVENTS[kind].name} is funded.`;
        this.store.addMatchEvent(m.id, now, 'bounty', text, null);
        if (m.chat_id !== null) this.store.enqueue(m.chat_id, text);
      });
      this.log(`events: funded match ${m.id} (${kind}) with ${grant.amount}, tx ${tx}`);
    }
  }

  // ----------------------------------------------------------- bounties

  private async bounties(now: number): Promise<void> {
    for (const m of this.store.openMatches()) {
      if (m.bounty_checked === 1 || m.chat_id === null || m.event_kind !== null || formatOf(m) !== 'duel') continue;
      if (now < m.start_ts - FUND_LEAD_SEC) continue;
      const done = () => this.store.setMatch(m.id, { bounty_checked: 1 });
      const players = this.store.players(m.id);
      if (now >= m.start_ts || players.length !== 2) {
        if (now >= m.start_ts) done();
        continue;
      }
      const holders = players
        .map((p) => this.game.player(p.address))
        .filter((p) => p?.bounty)
        .sort((x, y) => y!.streak - x!.streak);
      const holder = holders[0];
      if (!holder) {
        done();
        continue;
      }
      const other = players.find((p) => p.address !== holder.address)!;
      const gap = Math.abs(holder.rating - (this.game.player(other.address)?.rating ?? START_RATING));
      if (gap > BOUNTY_RATING_GAP) {
        done();
        continue;
      }
      const vault = (await this.chain.vaultStats()).balance;
      const price = bountyPrice(vault, holder.streak);
      const stake = BigInt(m.stake);
      const grant = this.budget.grant({ kind: 'bounty', want: price < stake ? price : stake, vault, now, chatId: m.chat_id, address: holder.address });
      done();
      if (grant.amount <= 0n) {
        this.log(`events: no bounty on match ${m.id}: ${grant.reason}`);
        continue;
      }
      const tx = await this.chain.fundFromVault(m.id, grant.amount);
      this.store.tx(() => {
        this.budget.record({ kind: 'bounty', amount: grant.amount, now, matchId: m.id, chatId: m.chat_id, address: holder.address, tx });
        this.store.setMatch(m.id, { bounty_on: holder.address, bounty_amount: grant.amount.toString() });
        const who = nameOf({ username: this.store.userByAddress(holder.address)?.username ?? null, address: holder.address });
        const text = bountyPaidText(m, who, grant.amount);
        this.store.addMatchEvent(m.id, now, 'bounty', text, holder.address);
        this.store.enqueue(m.chat_id!, text);
      });
      this.log(`events: bounty of ${grant.amount} on ${holder.address} in match ${m.id}, tx ${tx}`);
    }
  }

  // ---------------------------------------------------------------- api

  /** What is coming up, for GET /api/events. Bonus is what the rule would pay at this vault balance. */
  upcoming(now: number, vault: bigint): Upcoming[] {
    if (!this.cfg.eventsEnabled) return [];
    const left = this.budget.remaining(vault, now);
    const bonus = (kind: EventKind): string => {
      const b = eventBonus(kind, vault);
      return (kind === 'finale' || b < left ? b : left).toString();
    };
    const rows: Upcoming[] = [];
    const open: MatchRow[] = this.store.openEventMatches().filter((m) => m.start_ts > now && (m.event_kind ?? '') in EVENTS);
    for (const m of open) {
      const kind = m.event_kind as EventKind;
      rows.push({ kind, name: EVENTS[kind].name, startTs: m.start_ts, matchId: m.id, bonus: bonus(kind) });
    }
    for (const kind of SCHEDULED) {
      const startTs = nextEventStart(kind, now);
      if (!rows.some((r) => r.kind === kind && r.startTs === startTs)) rows.push({ kind, name: EVENTS[kind].name, startTs, matchId: null, bonus: bonus(kind) });
    }
    if (this.game.state.meta.season1Start !== null) {
      const season = this.game.season(now);
      const startTs = season.endTs - DAY;
      if (startTs > now && !rows.some((r) => r.kind === 'finale')) {
        rows.push({ kind: 'finale', name: EVENTS.finale.name, startTs, matchId: this.finaleMatchId(season.number), bonus: bonus('finale') });
      }
    }
    return rows.sort((x, y) => x.startTs - y.startTs || (x.matchId ?? 0) - (y.matchId ?? 0));
  }
}
