import type { Boards } from '../boards.js';
import { phaseOf } from '../boards.js';
import { revertName, type ChainLayer } from '../chain.js';
import type { MatchFormat, MatchRow, Store, UserRow } from '../db.js';
import { parseWindow, type HlSource, type PnlWindow } from '../hl/types.js';
import { h2hOf, holdsBelt, isRivalry, nemesisOf } from '../game/engine.js';
import { BADGES, BELT_MIN_STAKE, RANKED_AFTER, REVENGE_WINDOW_SEC, SEASON_SEC, levelOf, xpForLevel } from '../game/rules.js';
import type { Game } from '../game/service.js';
import { createLinkCode } from '../link.js';
import type { Stats } from '../stats.js';
import type { Trader } from '../trading/service.js';
import { fmtBps, fmtDuration, fmtUsd, fmtUsdc, shortAddr } from '../util/format.js';
import { SCORING_LONG, SCORING_NOTE, boardText, matchLabel, matchLine, nameOf } from './copy.js';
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
  type Command,
} from './parse.js';
import type { Reply, Update } from './types.js';

export interface BotConfig {
  webUrl: string;
  startDelaySec: number;
  adminTgIds: number[];
  createCooldownSec: number;
  tradingEnabled: boolean;
  botUsername?: string;
  /** Global switch for automatic vault events. Defaults to on. */
  eventsEnabled?: boolean;
  minRatedEquityUsd?: number;
}

export interface BotDeps {
  store: Store;
  chain: ChainLayer;
  hl: HlSource;
  boards: Boards;
  stats: Stats;
  game: Game;
  cfg: BotConfig;
  /** Present only when TRADING_ENABLED=1. */
  trader?: Trader | null;
  log?: (msg: string) => void;
}

const MIN_START_DELAY_SEC = 10;
const TAUNT_MAX = 240;

const HELP = [
  'PERPDUEL. PvP for perps.',
  '',
  'Duel',
  '/duel @user <stake> <duration>  1v1, winner takes the pot',
  '/room <stake> <duration> [max]  open room, winner takes all',
  '/tournament <stake> <duration> [max] [top3]  top3 pays 60/30/10',
  '/clanwar <clan> <stake> <duration> [perSide]  your clan vs theirs',
  '/matches  what is open and live here',
  '/board [id]  live scoreboard',
  '',
  'Clans',
  '/clan  your clan. Also: /clan create <name>, /clan join <name>, /clan bind',
  '/clans  clan leaderboard',
  '/taunt <clan> <text>  talk your talk in their group',
  '',
  'Ladder',
  '/profile [@user]  rating, tier, record, badges',
  '/rank  the ladder top 10 and where you stand',
  '/h2h @user  your head to head',
  '/star  who is Sheriff of this group',
  '/rematch  lost a duel? 30 minutes to run it back',
  '/season  the current season',
  '/badges  what you have earned',
  '/bounties  who has a price on their head',
  '/events on|off  automatic vault events here (group admins)',
  '',
  'Stats',
  '/positions [@user]   /pnl [@user] [1d|7d|30d]',
  '/leaderboard [1d|7d|30d]  this group by PnL',
  '/feed on|off  trade feed (group admins)',
  '',
  'Money',
  '/vault  the prize vault',
  '/claim  your winnings',
  '/link  connect your wallet (DM me)',
  '',
  'Stakes are USDC. Durations look like 10m, 1h, 24h, 7d.',
].join('\n');

const TRADING_HELP = ['', 'Trade', '/long <coin> <leverage> <margin>', '/short <coin> <leverage> <margin>', '/close <coin> [percent]'].join('\n');

/** Friendly text for the custom errors the contracts can throw at the operator. */
const REVERTS: Record<string, string> = {
  BadParams: 'The Arena rejected those numbers. Check the stake, duration and seat count.',
  NotOperator: 'The operator wallet is not a vault operator.',
  Full: 'That match already has the maximum number of sponsors.',
  NotOpen: 'That match is not open anymore.',
};

/** Commands shown in Telegram's command menu. */
export const MENU_COMMANDS: { command: string; description: string }[] = [
  { command: 'duel', description: 'Call someone out: /duel @user 25 1h' },
  { command: 'room', description: 'Open room, winner takes all' },
  { command: 'tournament', description: 'Bigger field, top 3 can get paid' },
  { command: 'clanwar', description: 'Your clan vs theirs' },
  { command: 'rematch', description: 'Run back the duel you just lost' },
  { command: 'matches', description: 'What is open and live here' },
  { command: 'board', description: 'Live scoreboard' },
  { command: 'profile', description: 'Rating, tier, record, badges' },
  { command: 'rank', description: 'The ladder' },
  { command: 'h2h', description: 'Head to head with @user' },
  { command: 'star', description: 'Who is Sheriff of this group' },
  { command: 'season', description: 'The current season' },
  { command: 'badges', description: 'What you have earned' },
  { command: 'bounties', description: 'Who has a price on their head' },
  { command: 'events', description: 'Automatic vault events on or off' },
  { command: 'clan', description: 'Your clan' },
  { command: 'clans', description: 'Clan standings' },
  { command: 'leaderboard', description: 'This group by PnL' },
  { command: 'positions', description: 'Open positions' },
  { command: 'pnl', description: 'PnL over 1d, 7d or 30d' },
  { command: 'vault', description: 'The prize vault' },
  { command: 'claim', description: 'Your winnings' },
  { command: 'link', description: 'Connect your wallet (DM)' },
  { command: 'help', description: 'Every command' },
];

/** The bot's brain. Knows nothing about Telegram: updates in, replies out. */
export class Bot {
  private lastCreate = new Map<number, number>();

  constructor(private d: BotDeps) {}

  private log(msg: string): void {
    this.d.log?.(msg);
  }

  private isGlobalAdmin(u: Update): boolean {
    return this.d.cfg.adminTgIds.includes(u.from.id);
  }

  async handle(u: Update): Promise<Reply[]> {
    if (!u || typeof u.text !== 'string' || !Number.isFinite(u.chatId) || !Number.isFinite(u.from?.id)) return [];
    const c = parseCommand(u.text, this.d.cfg.botUsername);
    this.d.store.seeUser(u.from.id, u.from.username ?? null);
    this.d.store.seeChat(u.chatId, u.chatType, u.from.id);
    if (u.chatType === 'group' && typeof u.chatTitle === 'string' && u.chatTitle) this.d.store.setChatTitle(u.chatId, u.chatTitle);
    if (!c) return [];
    const say = (text: string): Reply[] => [{ chatId: u.chatId, text }];
    try {
      const out = await this.route(u, c);
      return typeof out === 'string' ? say(out) : out;
    } catch (e) {
      const name = revertName(e);
      this.log(`bot: /${c.cmd} failed: ${(e as Error).message}`);
      if (name) return say(REVERTS[name] ?? `The chain said no (${name}).`);
      return say('Something jammed. Give it a moment and try again.');
    }
  }

  private route(u: Update, c: Command): Promise<string | Reply[]> | string | Reply[] {
    switch (c.cmd) {
      case 'start':
        return this.start(u);
      case 'help':
        return HELP + (this.d.cfg.tradingEnabled ? TRADING_HELP : '') + '\n\n' + SCORING_LONG;
      case 'whoami':
        return `Your Telegram id is ${u.from.id}.${this.isGlobalAdmin(u) ? ' You are an admin here.' : ''}`;
      case 'link':
        return this.link(u);
      case 'duel':
        return this.duel(u, c);
      case 'room':
        return this.room(u, c);
      case 'tournament':
        return this.tournament(u, c);
      case 'clanwar':
        return this.clanwar(u, c);
      case 'matches':
        return this.matches(u);
      case 'board':
        return this.board(u, c);
      case 'clan':
        return this.clan(u, c);
      case 'clans':
        return this.clans();
      case 'taunt':
        return this.taunt(u, c);
      case 'positions':
        return this.positions(u, c);
      case 'pnl':
        return this.pnl(u, c);
      case 'leaderboard':
        return this.leaderboard(u, c);
      case 'feed':
        return this.feed(u, c);
      case 'vault':
        return this.vault(u, c);
      case 'claim':
        return this.claim(u);
      case 'profile':
        return this.profile(u, c);
      case 'rank':
        return this.rank(u);
      case 'h2h':
        return this.h2h(u, c);
      case 'star':
      case 'belt':
        return this.belt(u);
      case 'rematch':
        return this.rematch(u);
      case 'season':
        return this.season();
      case 'badges':
        return this.badges(u, c);
      case 'events':
        return this.events(u, c);
      case 'bounties':
        return this.bounties();
      case 'long':
      case 'short':
        return this.openTrade(u, c);
      case 'close':
        return this.closeTrade(u, c);
      default:
        return [];
    }
  }

  // ------------------------------------------------------------ helpers

  private me(u: Update): UserRow | undefined {
    return this.d.store.user(u.from.id);
  }

  private linkHint(): string {
    return 'Link your wallet first: DM me /link.';
  }

  /** The user a command points at: an @mention if given, otherwise the caller. */
  private target(u: Update, arg: string | undefined): { user: UserRow | undefined; label: string; explicit: boolean } {
    const name = parseMention(arg);
    if (name) return { user: this.d.store.userByUsername(name), label: `@${name}`, explicit: true };
    const m = u.mentions?.find((x) => x.id !== undefined);
    if (m?.id !== undefined) {
      const user = this.d.store.user(m.id);
      return { user, label: user?.username ? `@${user.username}` : 'that user', explicit: true };
    }
    const me = this.me(u);
    return { user: me, label: me?.username ? `@${me.username}` : 'you', explicit: false };
  }

  /** Common gate for commands where the operator pays gas to open a match. */
  private canCreate(u: Update): string | null {
    const me = this.me(u);
    if (!me?.address) return `${this.linkHint()} Then come back and call the duel.`;
    if (!this.d.chain.hasOperator()) return 'Match creation is offline right now: the operator wallet is not configured.';
    const last = this.lastCreate.get(u.from.id) ?? 0;
    const wait = this.d.cfg.createCooldownSec * 1000 - (Date.now() - last);
    if (wait > 0) return `Easy, partner. One match at a time. Try again in ${Math.ceil(wait / 1000)}s.`;
    return null;
  }

  private async startTs(): Promise<number> {
    return (await this.d.chain.now()) + Math.max(MIN_START_DELAY_SEC, this.d.cfg.startDelaySec);
  }

  private startsIn(): string {
    return fmtDuration(Math.max(MIN_START_DELAY_SEC, this.d.cfg.startDelaySec));
  }

  private recordCreate(u: Update, matchId: number, format: MatchFormat): void {
    this.lastCreate.set(u.from.id, Date.now());
    this.d.store.setMatchOrigin(matchId, u.chatId, format, u.from.id);
  }

  private clanNames(m: MatchRow): [string, string] {
    if (m.mode !== 1) return ['', ''];
    return [this.d.store.clan(m.clan_a)?.name ?? `clan ${m.clan_a}`, this.d.store.clan(m.clan_b)?.name ?? `clan ${m.clan_b}`];
  }

  // ----------------------------------------------------------- commands

  private start(u: Update): string {
    const me = this.me(u);
    const status = me?.address
      ? `Wallet linked: ${shortAddr(me.address)}. You are cleared to duel.`
      : 'No wallet linked yet. DM me /link to connect the wallet you trade Hyperliquid with.';
    return [
      'Welcome to PERPDUEL. PvP for perps.',
      '',
      'Stake USDC, trade your own Hyperliquid account, best PnL % takes the pot. Duels, rooms, tournaments and clan wars, all settled on Elysium.',
      '',
      status,
      '',
      'How to play',
      '1. /link in a DM to connect your wallet',
      '2. /duel @rival 25 1h in a group to call someone out',
      '3. Both stake in the web app, then trade. The board updates live.',
      '4. Winner claims with /claim',
      '',
      SCORING_LONG,
      '',
      'Send /help for every command.',
    ].join('\n');
  }

  private link(u: Update): string {
    if (u.chatType !== 'private') return 'Wallet linking happens in private. DM me /link.';
    const code = createLinkCode(this.d.store, u.from.id);
    const me = this.me(u);
    const again = me?.address ? ` You are linked to ${shortAddr(me.address)} now. Signing again replaces it.` : '';
    return `Open this, connect your wallet and sign the message. No gas, no transaction.\n${this.d.cfg.webUrl}/link?code=${code}\nThe code is good for 15 minutes.${again}`;
  }

  private async duel(u: Update, c: Command): Promise<string> {
    const usage = 'Usage: /duel @user <stake> <duration>, like /duel @rival 25 1h';
    const rival = parseMention(c.args[0]);
    if (!rival || c.args.length !== 3) return usage;
    const stake = parseAmount(c.args[1]);
    if (!stake.ok) return `${stake.error}\n${usage}`;
    const dur = parseDuration(c.args[2]);
    if (!dur.ok) return `${dur.error}\n${usage}`;
    if (u.from.username && rival.toLowerCase() === u.from.username.toLowerCase()) {
      return 'Drawing on yourself does not pay. Pick someone else.';
    }
    const gate = this.canCreate(u);
    if (gate) return gate;

    const { matchId } = await this.d.chain.createFFA({
      stake: stake.value,
      startTs: await this.startTs(),
      duration: dur.value,
      maxPlayers: 2,
      payoutBps: [10_000],
    });
    this.recordCreate(u, matchId, 'duel');
    const me = u.from.username ? `@${u.from.username}` : 'The challenger';
    return [
      `DUEL #${matchId}. ${me} calls out @${rival}.`,
      `${fmtUsdc(stake.value)} USDC each, ${fmtDuration(dur.value)} on the clock, winner takes the pot.`,
      `High noon in ${this.startsIn()}. Stake before then or it is off:`,
      `${this.d.cfg.webUrl}/m/${matchId}`,
      SCORING_NOTE,
    ].join('\n');
  }

  private async room(u: Update, c: Command): Promise<string> {
    const usage = 'Usage: /room <stake> <duration> [max], like /room 10 1h 8';
    if (c.args.length < 2 || c.args.length > 3) return usage;
    const stake = parseAmount(c.args[0]);
    if (!stake.ok) return `${stake.error}\n${usage}`;
    const dur = parseDuration(c.args[1]);
    if (!dur.ok) return `${dur.error}\n${usage}`;
    const max = c.args[2] === undefined ? { ok: true as const, value: 8 } : parseIntIn(c.args[2], 2, 32, 'player cap');
    if (!max.ok) return `${max.error}\n${usage}`;
    const gate = this.canCreate(u);
    if (gate) return gate;

    const { matchId } = await this.d.chain.createFFA({
      stake: stake.value,
      startTs: await this.startTs(),
      duration: dur.value,
      maxPlayers: max.value,
      payoutBps: [10_000],
    });
    this.recordCreate(u, matchId, 'room');
    return [
      `ROOM #${matchId} is open. ${max.value} seats, ${fmtUsdc(stake.value)} USDC to get in.`,
      `${fmtDuration(dur.value)} of trading, winner takes all. Doors close in ${this.startsIn()}.`,
      `${this.d.cfg.webUrl}/m/${matchId}`,
      SCORING_NOTE,
    ].join('\n');
  }

  private async tournament(u: Update, c: Command): Promise<string> {
    const usage = 'Usage: /tournament <stake> <duration> [max] [top3], like /tournament 20 24h 16 top3';
    if (c.args.length < 2) return usage;
    const stake = parseAmount(c.args[0]);
    if (!stake.ok) return `${stake.error}\n${usage}`;
    const dur = parseDuration(c.args[1]);
    if (!dur.ok) return `${dur.error}\n${usage}`;
    const opts = parseTournamentOpts(c.args.slice(2));
    if (!opts.ok) return `${opts.error}\n${usage}`;
    const { maxPlayers, top3, fund } = opts.value;
    if (fund !== null && !this.isGlobalAdmin(u)) return 'Only PerpDuel admins can sponsor a tournament from the prize vault.';
    const gate = this.canCreate(u);
    if (gate) return gate;
    if (fund !== null) {
      const { balance } = await this.d.chain.vaultStats();
      if (balance < fund) return `The vault holds ${fmtUsdc(balance)} USDC. Not enough to fund ${fmtUsdc(fund)}.`;
    }

    const { matchId } = await this.d.chain.createFFA({
      stake: stake.value,
      startTs: await this.startTs(),
      duration: dur.value,
      maxPlayers,
      payoutBps: top3 ? [6000, 3000, 1000] : [10_000],
    });
    this.recordCreate(u, matchId, 'tournament');
    let sponsor = '';
    if (fund !== null) {
      try {
        await this.d.chain.fundFromVault(matchId, fund);
        sponsor = `The prize vault adds ${fmtUsdc(fund)} USDC on top.`;
      } catch (e) {
        this.log(`bot: fund match ${matchId} failed: ${(e as Error).message}`);
        sponsor = 'Vault funding failed. The tournament is open without the bonus.';
      }
    }
    return [
      `TOURNAMENT #${matchId}. ${maxPlayers} seats, ${fmtUsdc(stake.value)} USDC entry, ${fmtDuration(dur.value)} of trading.`,
      top3 ? 'Top 3 get paid: 60 / 30 / 10.' : 'Winner takes all.',
      ...(sponsor ? [sponsor] : []),
      `Entries close in ${this.startsIn()}.`,
      `${this.d.cfg.webUrl}/m/${matchId}`,
      SCORING_NOTE,
    ].join('\n');
  }

  private async clanwar(u: Update, c: Command): Promise<string | Reply[]> {
    const usage = 'Usage: /clanwar <clan> <stake> <duration> [perSide], like /clanwar bears 25 24h 5';
    if (c.args.length < 3 || c.args.length > 4) return usage;
    const name = parseClanName(c.args[0]);
    if (!name.ok) return `${name.error}\n${usage}`;
    const stake = parseAmount(c.args[1]);
    if (!stake.ok) return `${stake.error}\n${usage}`;
    const dur = parseDuration(c.args[2]);
    if (!dur.ok) return `${dur.error}\n${usage}`;
    const per = c.args[3] === undefined ? { ok: true as const, value: 5 } : parseIntIn(c.args[3], 1, 16, 'gunslingers per side');
    if (!per.ok) return `${per.error}\n${usage}`;
    const gate = this.canCreate(u);
    if (gate) return gate;

    const me = this.me(u)!;
    const mine = await this.d.chain.clanOf(me.address!);
    if (mine === 0) return `You ride under no banner. Start one: ${this.d.cfg.webUrl}/clans/new`;
    const theirs = await this.d.chain.clanIdByName(name.value);
    if (theirs === 0) return `No clan called ${name.value}. Check /clans.`;
    if (theirs === mine) return 'That is your own clan. Civil wars are not on the schedule.';
    const mineInfo = await this.d.chain.clanInfo(mine);

    const { matchId } = await this.d.chain.createClanWar({
      stake: stake.value,
      startTs: await this.startTs(),
      duration: dur.value,
      perSide: per.value,
      clanA: mine,
      clanB: theirs,
    });
    this.recordCreate(u, matchId, 'clanwar');
    const text = [
      `CLAN WAR #${matchId}. ${mineInfo?.name ?? 'clan ' + mine} vs ${name.value}.`,
      `Up to ${per.value} a side, ${fmtUsdc(stake.value)} USDC each, ${fmtDuration(dur.value)}. Best average PnL takes the pot.`,
      `Sign up in the next ${this.startsIn()}:`,
      `${this.d.cfg.webUrl}/m/${matchId}`,
      SCORING_NOTE,
    ].join('\n');
    // Let the other clan know they have been called out.
    const out: Reply[] = [{ chatId: u.chatId, text }];
    const theirChat = this.d.store.clan(theirs)?.chat_id;
    if (theirChat !== null && theirChat !== undefined && theirChat !== u.chatId) out.push({ chatId: theirChat, text });
    return out;
  }

  private async matches(u: Update): Promise<string> {
    const now = await this.d.chain.now();
    let rows: MatchRow[];
    if (u.chatType === 'group') {
      rows = this.d.store.matchesForChat(u.chatId, 50);
    } else {
      const me = this.me(u);
      rows = me?.address ? this.d.store.matchesForAddress(me.address) : [];
    }
    rows = rows.filter((m) => m.state === 'open').slice(0, 10);
    if (rows.length === 0) {
      return u.chatType === 'group'
        ? 'No matches yet. Call one: /duel @user 25 1h'
        : 'You are not in any open match. Start one in a group with /duel or /room.';
    }
    const lines = rows.map((m) => `${matchLine(m, this.d.store.playerCount(m.id), now)}\n${this.d.cfg.webUrl}/m/${m.id}`);
    return ['On the schedule:', ...lines].join('\n');
  }

  private async board(u: Update, c: Command): Promise<string> {
    let id: number | null = null;
    if (c.args[0] !== undefined) {
      if (!/^#?\d{1,9}$/.test(c.args[0])) return 'Usage: /board [id], like /board 12';
      id = Number(c.args[0].replace('#', ''));
    } else {
      const now = await this.d.chain.now();
      const here = this.d.store.matchesForChat(u.chatId, 50);
      const live = here.find((m) => phaseOf(m, now) === 'live') ?? here.find((m) => m.state === 'open') ?? here[0];
      id = live?.id ?? null;
    }
    if (id === null) return 'No matches here yet. Give me an id: /board 12';
    const b = await this.d.boards.get(id);
    if (!b) return `There is no match #${id}.`;
    const [a, z] = this.clanNames(b.match);
    return `${boardText(b, a, z)}\n${this.d.cfg.webUrl}/m/${id}`;
  }

  private async clan(u: Update, c: Command): Promise<string> {
    const sub = (c.args[0] ?? '').toLowerCase();
    const web = this.d.cfg.webUrl;
    if (sub === 'create') {
      const name = parseClanName(c.args[1]);
      if (!name.ok) return `${name.error}\nUsage: /clan create <name>`;
      if ((await this.d.chain.clanIdByName(name.value)) !== 0) return `${name.value} is taken. Pick another banner.`;
      return `Raise the ${name.value} banner here:\n${web}/clans/new?name=${name.value}`;
    }
    if (sub === 'join') {
      const name = parseClanName(c.args[1]);
      if (!name.ok) return `${name.error}\nUsage: /clan join <name>`;
      const id = await this.d.chain.clanIdByName(name.value);
      if (id === 0) return `No clan called ${name.value}. Check /clans.`;
      return `Join ${name.value} here:\n${web}/clans/${id}`;
    }
    const me = this.me(u);
    if (!me?.address) return this.linkHint();
    const id = await this.d.chain.clanOf(me.address);
    if (sub === 'bind') {
      if (u.chatType !== 'group') return 'Run /clan bind inside the group you want to bind.';
      if (id === 0) return 'You are not in a clan.';
      const info = await this.d.chain.clanInfo(id);
      if (!info || info.leader.toLowerCase() !== me.address.toLowerCase()) return 'Only the clan leader can bind a group.';
      this.d.store.upsertClan({ id, name: info.name, leader: info.leader, open: info.open });
      this.d.store.bindClanChat(id, u.chatId);
      return `This group is now home turf for ${info.name}. War results and taunts land here.`;
    }
    if (sub !== '') return 'Usage: /clan, /clan create <name>, /clan join <name>, /clan bind';
    if (id === 0) return `You ride under no banner.\nStart one: /clan create <name>\nOr join one: /clan join <name>`;
    const info = await this.d.chain.clanInfo(id);
    if (!info) return 'Your clan could not be found on chain.';
    const members = this.d.store.clanMembers(id);
    const names = members.slice(0, 20).map((a) => {
      const label = nameOf({ username: this.d.store.userByAddress(a)?.username ?? null, address: a });
      return a === info.leader.toLowerCase() ? `${label} (leader)` : label;
    });
    const weekly = members.length ? await this.d.stats.averageWeekly(members) : null;
    return [
      `${info.name.toUpperCase()}  ${info.wins}W ${info.losses}L ${info.draws}D`,
      `${info.members} members, ${info.open ? 'open to all' : 'invite only'}. 7d average PnL: ${fmtBps(weekly)}`,
      ...(names.length ? [names.join(', ') + (members.length > names.length ? ', ...' : '')] : []),
      `${web}/clans/${id}`,
    ].join('\n');
  }

  private async clans(): Promise<string> {
    const all = this.d.store.clans();
    if (all.length === 0) return `No clans yet. Be the first: /clan create <name>`;
    const top = all.slice(0, 10);
    const weekly = await Promise.all(top.map((cl) => this.d.stats.averageWeekly(this.d.store.clanMembers(cl.id))));
    const byWins = top.map((cl, i) => `${i + 1}. ${cl.name}  ${cl.wins}W ${cl.losses}L ${cl.draws}D`);
    const byPnl = top
      .map((cl, i) => ({ name: cl.name, bps: weekly[i] }))
      .filter((x) => x.bps !== null)
      .sort((a, b) => (b.bps as number) - (a.bps as number))
      .map((x, i) => `${i + 1}. ${x.name}  ${fmtBps(x.bps)}`);
    return ['CLAN STANDINGS', 'By wins', ...byWins, '', 'By 7d average PnL', ...(byPnl.length ? byPnl : ['-'])].join('\n');
  }

  private taunt(u: Update, c: Command): string | Reply[] {
    const usage = 'Usage: /taunt <clan> <text>';
    const name = parseClanName(c.args[0]);
    if (!name.ok || c.args.length < 2) return usage;
    const me = this.me(u);
    if (!me?.address) return this.linkHint();
    const clan = this.d.store.clanByName(name.value);
    if (!clan) return `No clan called ${name.value}.`;
    if (clan.chat_id === null) return `${clan.name} has no home group bound yet. Nowhere to send it.`;
    const text = c.rest.slice(c.rest.indexOf(c.args[0]) + c.args[0].length).trim().replace(/\s+/g, ' ').slice(0, TAUNT_MAX);
    if (!text) return usage;
    const mine = this.d.store.clanOfAddress(me.address);
    const from = `${me.username ? '@' + me.username : shortAddr(me.address)}${mine ? ' of ' + mine.name : ''}`;
    return [
      { chatId: clan.chat_id, text: `Incoming from ${from}:\n"${text}"` },
      { chatId: u.chatId, text: `Delivered to ${clan.name}. Now back it up.` },
    ];
  }

  private async positions(u: Update, c: Command): Promise<string> {
    const t = this.target(u, c.args[0]);
    if (!t.user?.address) return t.explicit ? `${t.label} has not linked a wallet.` : this.linkHint();
    const [positions, equity] = await Promise.all([this.d.hl.positions(t.user.address), this.d.hl.accountValue(t.user.address)]);
    const head = `${t.label === 'you' ? 'Your' : t.label + "'s"} book. Account value ${fmtUsd(equity)}`;
    if (positions.length === 0) return `${head}\nFlat. No open positions.`;
    const lines = positions.map((p) => {
      const side = p.szi > 0 ? 'LONG' : 'SHORT';
      const lev = p.leverage ? ` ${p.leverage}x` : '';
      return `${p.coin} ${side}${lev}  ${fmtUsd(Math.abs(p.szi) * p.entryPx)} at ${p.entryPx}  uPnL ${fmtUsd(p.unrealizedPnl)}`;
    });
    return [head, ...lines].join('\n');
  }

  private windowArg(args: string[]): { window: PnlWindow | null; rest: string[] } {
    const i = args.findIndex((a) => /^\d+d$/i.test(a));
    if (i === -1) return { window: '7d', rest: args };
    return { window: parseWindow(args[i]), rest: args.filter((_, j) => j !== i) };
  }

  private async pnl(u: Update, c: Command): Promise<string> {
    const { window, rest } = this.windowArg(c.args);
    if (!window) return 'Usage: /pnl [@user] [1d|7d|30d]';
    const t = this.target(u, rest[0]);
    if (!t.user?.address) return t.explicit ? `${t.label} has not linked a wallet.` : this.linkHint();
    const r = await this.d.hl.pnlWindow(t.user.address, window);
    const who = t.label === 'you' ? 'You' : t.label;
    if (r.pnlBps === null) return `${who}: no Hyperliquid history for ${window}.`;
    return `${who} over ${window}: ${fmtBps(r.pnlBps)} (${fmtUsd(r.pnlUsd)})`;
  }

  private async leaderboard(u: Update, c: Command): Promise<string> {
    const window = parseWindow(c.args[0]);
    if (!window) return 'Usage: /leaderboard [1d|7d|30d]';
    if (u.chatType !== 'group') return 'Run /leaderboard in a group to rank its members.';
    const members = this.d.store.chatLinkedMembers(u.chatId);
    if (members.length === 0) return `Nobody here has linked a wallet yet. ${this.linkHint()}`;
    const bps = await this.d.stats.many(members.map((m) => m.address!), window);
    const rows = members
      .map((m) => ({ who: nameOf({ username: m.username, address: m.address! }), bps: bps.get(m.address!) ?? null }))
      .sort((a, b) => (b.bps ?? -Infinity) - (a.bps ?? -Infinity))
      .slice(0, 15);
    return [`LEADERBOARD, ${window}`, ...rows.map((r, i) => `${i + 1}. ${r.who}  ${fmtBps(r.bps)}`)].join('\n');
  }

  private feed(u: Update, c: Command): string {
    const arg = (c.args[0] ?? '').toLowerCase();
    if (u.chatType !== 'group') return 'The trade feed is a group thing. Run /feed on in a group.';
    if (arg !== 'on' && arg !== 'off') return `Usage: /feed on|off. It is ${this.d.store.feedOn(u.chatId) ? 'on' : 'off'} right now.`;
    if (!u.isAdmin && !this.isGlobalAdmin(u)) return 'Only group admins can switch the trade feed.';
    this.d.store.setFeed(u.chatId, arg === 'on');
    return arg === 'on'
      ? 'Trade feed is ON. Opens, closes and liquidations from linked members land here.'
      : 'Trade feed is OFF. Trade in peace.';
  }

  private async vault(u: Update, c: Command): Promise<string> {
    if ((c.args[0] ?? '').toLowerCase() === 'deposit') {
      if (!this.isGlobalAdmin(u)) return 'Only PerpDuel admins can deposit from the operator wallet.';
      const amt = parseAmount(c.args[1], 'amount');
      const source = (c.args[2] ?? '').toLowerCase();
      if (!amt.ok || !/^[a-z0-9_-]{1,16}$/.test(source)) return 'Usage: /vault deposit <amount> <source>, like /vault deposit 500 bot';
      await this.d.chain.vaultDeposit(amt.value, source);
      return `Deposited ${fmtUsdc(amt.value)} USDC into the prize vault, source "${source}".`;
    }
    const v = await this.d.chain.vaultStats();
    return [
      'PRIZE VAULT',
      `Balance: ${fmtUsdc(v.balance)} USDC`,
      `In from match fees: ${fmtUsdc(v.totalFromFees)} USDC`,
      `In from deposits: ${fmtUsdc(v.totalDeposited)} USDC`,
      `Out to prize pools: ${fmtUsdc(v.totalFunded)} USDC`,
      'Money only leaves one way: into a match prize pool.',
      this.d.cfg.webUrl,
    ].join('\n');
  }

  private async claim(u: Update): Promise<string> {
    const me = this.me(u);
    if (!me?.address) return this.linkHint();
    const amount = await this.d.chain.claimable(me.address);
    if (amount === 0n) return 'Nothing to claim right now. Go win something.';
    return `You have ${fmtUsdc(amount)} USDC waiting.\nClaim it: ${this.d.cfg.webUrl}/claim`;
  }

  // --------------------------------------------------------- game layer

  /** Bounty prices are quoted against the vault, so refresh the balance the game holds. */
  private async refreshVault(): Promise<void> {
    try {
      this.d.game.vaultBalance = (await this.d.chain.vaultStats()).balance;
    } catch {
      // keep the last one
    }
  }

  private ratedHint(): string {
    return `Rated matches need a linked wallet and $${this.d.cfg.minRatedEquityUsd ?? 100} of equity at high noon.`;
  }

  private async profile(u: Update, c: Command): Promise<string> {
    const t = this.target(u, c.args[0]);
    if (!t.user?.address) return t.explicit ? `${t.label} has not linked a wallet.` : this.linkHint();
    await this.refreshVault();
    const g = this.d.game;
    const p = g.profile(t.user.address);
    const who = nameOf({ username: t.user.username, address: t.user.address });
    if (p.ratedMatches === 0) return `${who}: no rated matches yet. ${this.ratedHint()}`;
    const lines = [
      `${who}  ${p.tier}${p.rating === null ? '' : ' ' + p.rating}`,
      `Level ${p.level}, ${p.xp} XP (next level at ${p.xpNext})`,
      `Record ${p.record.wins}W ${p.record.losses}L ${p.record.draws}D over ${p.ratedMatches} rated matches. Streak ${p.streak}, best ${p.bestStreak}.`,
    ];
    if (p.ratedMatches < RANKED_AFTER) lines.push(`Ranked after ${RANKED_AFTER} rated matches: ${RANKED_AFTER - p.ratedMatches} to go.`);
    else if (p.peakTier !== p.tier) lines.push(`Peak tier: ${p.peakTier}.`);
    if (p.belt) lines.push('Sheriff. Holds a group Star.');
    if (p.bounty !== null) lines.push(BigInt(p.bounty) > 0n ? `Bounty on their head: ${fmtUsdc(p.bounty)} USDC.` : 'Bounty on their head.');
    if (p.nemesis) lines.push(`Nemesis: ${nameOf(p.nemesis)}.`);
    lines.push(p.badges.length ? `Badges ${p.badges.length}/${BADGES.length}: ${p.badges.map((b) => b.name).join(', ')}` : `Badges 0/${BADGES.length}.`);
    if (BigInt(p.totalWon) > 0n) lines.push(`Won in the street: ${fmtUsdc(p.totalWon)} USDC.`);
    return lines.join('\n');
  }

  private async rank(u: Update): Promise<string> {
    await this.refreshVault();
    const g = this.d.game;
    const top = g.ladder('global', 10);
    if (top.length === 0) return `The ladder is empty. The first rated match writes the first line. ${this.ratedHint()}`;
    const season = g.season(await this.d.chain.now());
    const lines = top.map((r) => {
      const flags = `${r.belt ? ' [star]' : ''}${r.bounty !== null ? ' [bounty]' : ''}`;
      return `${r.rank}. ${nameOf(r)}  ${r.rating ?? '-'} ${r.tier}  ${r.wins}W ${r.losses}L${flags}`;
    });
    const me = this.me(u);
    let mine = '';
    if (me?.address) {
      const pos = g.rankOf(me.address);
      const ref = g.ref(me.address);
      mine = pos === null ? 'You: not on the ladder yet.' : `You: #${pos}, ${ref.rating} ${ref.tier}.`;
    } else {
      mine = `You: not linked. ${this.linkHint()}`;
    }
    return [`THE LADDER, season ${season.number}`, ...lines, mine].join('\n');
  }

  private h2h(u: Update, c: Command): string {
    const me = this.me(u);
    if (!me?.address) return this.linkHint();
    const t = this.target(u, c.args[0]);
    if (!t.explicit) return 'Usage: /h2h @user';
    if (!t.user?.address) return `${t.label} has not linked a wallet.`;
    if (t.user.address === me.address) return 'You against you is a draw every time. Pick someone else.';
    const h = h2hOf(this.d.game.state, me.address, t.user.address);
    const a = nameOf({ username: me.username, address: me.address });
    const b = nameOf({ username: t.user.username, address: t.user.address });
    if (h.duels === 0) return `${a} vs ${b}: no rated duels yet. Fix that: /duel ${b} 25 1h`;
    const margin = h.marginBps === 0 ? 'Dead level on margin.' : `${h.marginBps > 0 ? a : b} is up ${(Math.abs(h.marginBps) / 100).toFixed(2)} points on total margin.`;
    const rivalry = isRivalry(h.duels) ? 'This is a rivalry.' : `Rivalry status at 5 duels: ${5 - h.duels} to go.`;
    const draws = h.draws ? `, ${h.draws} drawn` : '';
    return `${a} vs ${b}: ${h.wins}-${h.losses}${draws} over ${h.duels} rated duels.\n${margin}\n${rivalry}`;
  }

  private async belt(u: Update): Promise<string> {
    const g = this.d.game;
    if (u.chatType !== 'group') {
      const me = this.me(u);
      if (!me?.address) return this.linkHint();
      return holdsBelt(g.state, me.address) ? 'You hold a group Star. Keep it.' : 'You hold no Star. Stars live in groups: run /star there.';
    }
    const b = g.beltOf(u.chatId);
    const floor = fmtUsdc(BELT_MIN_STAKE);
    if (!b) return `No Star in this group yet. The first rated duel here at ${floor} USDC or more makes a Sheriff.`;
    const now = await this.d.chain.now();
    const who = g.name(b.holder);
    return [
      `THE STAR: ${who} is the Sheriff`,
      `Kept ${b.defences} ${b.defences === 1 ? 'time' : 'times'}, held for ${fmtDuration(Math.max(0, now - b.sinceTs))}.`,
      `Beat the Sheriff in a rated duel here at ${floor} USDC or more and the Star is yours.`,
    ].join('\n');
  }

  private async rematch(u: Update): Promise<string> {
    const me = this.me(u);
    if (!me?.address) return this.linkHint();
    if (u.chatType !== 'group') return 'Run /rematch in the group where you lost the duel.';
    const now = await this.d.chain.now();
    const last = this.d.store
      .matchesForChat(u.chatId, 50)
      .find((m) => m.state === 'settled' && m.mode === 0 && m.max_players === 2 && this.d.store.player(m.id, me.address!) !== undefined);
    const usage = `No duel of yours to run back here. You get ${REVENGE_WINDOW_SEC / 60} minutes after losing one.`;
    if (!last) return usage;
    const mine = this.d.store.player(last.id, me.address);
    const players = this.d.store.players(last.id);
    const rival = players.find((p) => p.address !== me.address);
    if (!rival || players.length !== 2) return usage;
    if (mine?.rank !== 2 || mine.pnl_bps === rival.pnl_bps) return 'Rematches are for the loser. You did not lose that one.';
    const since = now - (last.settled_ts ?? last.end_ts);
    if (since > REVENGE_WINDOW_SEC) return `Too late. The ${REVENGE_WINDOW_SEC / 60} minute revenge window on DUEL #${last.id} has closed. Call a fresh /duel.`;
    if (this.d.store.rematchOf(last.id)) return `The rematch of DUEL #${last.id} is already on the schedule. Check /matches.`;
    const gate = this.canCreate(u);
    if (gate) return gate;

    const stake = BigInt(last.stake);
    const duration = last.end_ts - last.start_ts;
    const { matchId } = await this.d.chain.createFFA({ stake, startTs: await this.startTs(), duration, maxPlayers: 2, payoutBps: [10_000] });
    this.recordCreate(u, matchId, 'duel');
    this.d.store.setMatchExtra(matchId, { rematch_of: last.id });
    const a = nameOf({ username: me.username, address: me.address });
    const b = nameOf({ username: this.d.store.userByAddress(rival.address)?.username ?? null, address: rival.address });
    return [
      `REMATCH. DUEL #${matchId}: ${a} wants it back from ${b}.`,
      `Same terms as #${last.id}: ${fmtUsdc(stake)} USDC each, ${fmtDuration(duration)} on the clock.`,
      `High noon in ${this.startsIn()}. Stake before then or it is off:`,
      `${this.d.cfg.webUrl}/m/${matchId}`,
      SCORING_NOTE,
    ].join('\n');
  }

  private async season(): Promise<string> {
    const g = this.d.game;
    const now = await this.d.chain.now();
    const s = g.season(now);
    const top = g.ladder('season', 5);
    const lines = top.map((r) => `${r.rank}. ${nameOf(r)}  ${r.rating ?? '-'}  ${r.wins}W ${r.losses}L`);
    return [
      `SEASON ${s.number}. ${fmtDuration(Math.max(0, s.endTs - now))} left of ${SEASON_SEC / 86_400} days.`,
      ...(lines.length ? lines : ['Nobody has a rated match this season yet.']),
      'When the season ends every rating moves halfway back to 1000 and streaks reset. XP, badges and Stars stay.',
      'The top 8 with 10 or more rated matches get the Season Finale invite.',
    ].join('\n');
  }

  private badges(u: Update, c: Command): string {
    const t = this.target(u, c.args[0]);
    if (!t.user?.address) return t.explicit ? `${t.label} has not linked a wallet.` : this.linkHint();
    const p = this.d.game.player(t.user.address);
    const have = new Set(Object.keys(p?.badges ?? {}));
    const who = t.explicit ? `${t.label} has` : 'You have';
    const earned = BADGES.filter((b) => have.has(b.id)).map((b) => `${b.name}: ${b.desc}`);
    const missing = BADGES.filter((b) => !have.has(b.id)).map((b) => b.name);
    return [
      `${who} ${earned.length} of ${BADGES.length} badges.`,
      ...earned,
      ...(missing.length ? [`Still out there: ${missing.join(', ')}`] : ['The full set. Nothing left to prove.']),
    ].join('\n');
  }

  private events(u: Update, c: Command): string {
    const arg = (c.args[0] ?? '').toLowerCase();
    if (u.chatType !== 'group') return 'Automatic events are a group thing. Run /events on in a group.';
    const on = this.d.store.eventsOn(u.chatId);
    const off = this.d.cfg.eventsEnabled === false ? ' Events are switched off server wide right now.' : '';
    if (arg !== 'on' && arg !== 'off') {
      return [
        `Automatic events are ${on ? 'ON' : 'OFF'} in this group.${off}`,
        'Daily Draw 18:00 UTC, Friday Showdown Fri 20:00 UTC, Sunday Range War Sun 16:00 UTC.',
        'The prize vault adds a bonus when 4 or more gunslingers are in. Group admins: /events on|off',
      ].join('\n');
    }
    if (!u.isAdmin && !this.isGlobalAdmin(u)) return 'Only group admins can switch automatic events.';
    this.d.store.setEvents(u.chatId, arg === 'on');
    return arg === 'on'
      ? `Automatic events are ON. Daily Draw, Friday Showdown and Sunday Range War will show up here on schedule, with a vault bonus when 4 or more are in.${off}`
      : 'Automatic events are OFF. The schedule is all yours.';
  }

  private async bounties(): Promise<string> {
    await this.refreshVault();
    const g = this.d.game;
    const holders = g.bountyHolders().slice(0, 15);
    if (holders.length === 0) return 'No bounties out. Win 3 in a row over 3 different gunslingers and the vault puts a price on your head.';
    const lines = holders.map((p) => {
      const price = BigInt(g.bountyOn(p.address) ?? '0');
      return `${g.name(p.address)}: ${p.streak} straight, ${price > 0n ? fmtUsdc(price) + ' USDC' : 'price pending'}`;
    });
    return ['WANTED', ...lines, 'Paid from the vault into their next duel against someone within 300 rating. Winner of that duel takes it.'].join('\n');
  }

  // ------------------------------------------------------------ trading

  private tradeGate(u: Update): { address: string; trader: Trader } | string {
    if (!this.d.cfg.tradingEnabled || !this.d.trader) return 'In-bot trading is switched off.';
    const me = this.me(u);
    if (!me?.address) return this.linkHint();
    return { address: me.address, trader: this.d.trader };
  }

  private async openTrade(u: Update, c: Command): Promise<string> {
    const g = this.tradeGate(u);
    if (typeof g === 'string') return g;
    const p = parseOpenTrade(c.args);
    if (!p.ok) return p.error.replace('/long', `/${c.cmd}`);
    const r = await g.trader.open(g.address, { ...p.value, isBuy: c.cmd === 'long' });
    return r.needsSetup ? `${r.text}\nSet it up here: ${this.d.cfg.webUrl}/trade-setup` : r.text;
  }

  private async closeTrade(u: Update, c: Command): Promise<string> {
    const g = this.tradeGate(u);
    if (typeof g === 'string') return g;
    const p = parseCloseTrade(c.args);
    if (!p.ok) return p.error;
    const r = await g.trader.close(g.address, p.value);
    return r.needsSetup ? `${r.text}\nSet it up here: ${this.d.cfg.webUrl}/trade-setup` : r.text;
  }
}
