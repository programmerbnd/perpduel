import { Bot as GrammyBot, InlineKeyboard } from 'grammy';
import type { Transport } from '../announcer.js';
import { MENU_COMMANDS, type Bot } from './core.js';
import type { Update } from './types.js';

/** Commands where the core needs to know if the sender is a group admin. */
const ADMIN_COMMANDS = /^\/(feed|events)\b/i;

const BUTTON_LABELS: [RegExp, string][] = [
  [/^\/m\/\d+/, 'Open the match'],
  [/^\/claim/, 'Claim winnings'],
  [/^\/link/, 'Link wallet'],
  [/^\/clans\/new/, 'Start the clan'],
  [/^\/clans/, 'Open the clan'],
  [/^\/trade-setup/, 'Set up trading'],
];

/**
 * The inline URL button for a message: its last link, labelled by where it goes. Null when the
 * text has no link or the link is one Telegram refuses on a button (localhost and bare hosts).
 */
export function linkButton(text: string): { label: string; url: string } | null {
  const urls = text.match(/https?:\/\/[^\s"<>]+/g);
  if (!urls) return null;
  const raw = urls[urls.length - 1].replace(/[.,;:!?)]+$/, '');
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const host = url.hostname;
  if (host === 'localhost' || !host.includes('.') || /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.startsWith('[')) return null;
  const label = BUTTON_LABELS.find(([re]) => re.test(url.pathname))?.[1] ?? 'Open PerpDuel';
  return { label, url: raw };
}

/**
 * Thin grammY adapter. Turns Telegram messages into core updates and sends the replies.
 * Plain text only: no parse mode, so nothing needs escaping.
 */
export class TelegramAdapter implements Transport {
  private tg: GrammyBot;
  username = '';

  constructor(
    token: string,
    private core: Bot,
    private log: (msg: string) => void = () => {},
  ) {
    this.tg = new GrammyBot(token);
    this.tg.on('message:text', async (ctx) => {
      const text = ctx.message.text;
      if (!text.startsWith('/')) {
        // Still remember who is in the group so leaderboards and the feed can find them.
        if (ctx.from) {
          await this.core.handle({
            chatId: ctx.chat.id,
            chatType: ctx.chat.type === 'private' ? 'private' : 'group',
            from: { id: ctx.from.id, username: ctx.from.username ?? null },
            text: '',
          });
        }
        return;
      }
      if (!ctx.from) return;
      const chatType = ctx.chat.type === 'private' ? 'private' : 'group';
      let isAdmin = false;
      if (chatType === 'group' && ADMIN_COMMANDS.test(text)) {
        try {
          const member = await ctx.getChatMember(ctx.from.id);
          isAdmin = member.status === 'creator' || member.status === 'administrator';
        } catch {
          isAdmin = false;
        }
      }
      const mentions: NonNullable<Update['mentions']> = [];
      for (const e of ctx.message.entities ?? []) {
        if (e.type === 'text_mention') mentions.push({ id: e.user.id, username: e.user.username });
        else if (e.type === 'mention') mentions.push({ username: text.slice(e.offset + 1, e.offset + e.length) });
      }
      const replies = await this.core.handle({
        chatId: ctx.chat.id,
        chatType,
        from: { id: ctx.from.id, username: ctx.from.username ?? null },
        text,
        mentions,
        isAdmin,
        chatTitle: 'title' in ctx.chat && typeof ctx.chat.title === 'string' ? ctx.chat.title : undefined,
      });
      for (const r of replies) {
        try {
          await this.send(r.chatId, r.text);
        } catch (e) {
          this.log(`telegram: send to ${r.chatId} failed: ${(e as Error).message}`);
        }
      }
    });
    this.tg.catch((err) => this.log(`telegram: ${err.message}`));
  }

  async start(): Promise<string> {
    await this.tg.init();
    this.username = this.tg.botInfo.username ?? '';
    try {
      await this.tg.api.setMyCommands(MENU_COMMANDS);
    } catch (e) {
      this.log(`telegram: setMyCommands failed: ${(e as Error).message}`);
    }
    // Long polling. start() resolves only when the bot stops, so do not await it.
    void this.tg.start({ drop_pending_updates: true }).catch((e) => this.log(`telegram: polling stopped: ${(e as Error).message}`));
    return this.username;
  }

  async stop(): Promise<void> {
    await this.tg.stop();
  }

  /** Plain text, with an inline URL button when the message carries a link. The link stays in the text too. */
  async send(chatId: number, text: string): Promise<void> {
    const body = text.slice(0, 4000);
    const base = { link_preview_options: { is_disabled: true } };
    const button = linkButton(body);
    if (button) {
      try {
        await this.tg.api.sendMessage(chatId, body, { ...base, reply_markup: new InlineKeyboard().url(button.label, button.url) });
        return;
      } catch (e) {
        // A button Telegram does not like must not cost the message. Send it plain.
        this.log(`telegram: button refused (${(e as Error).message}), sending plain`);
      }
    }
    await this.tg.api.sendMessage(chatId, body, base);
  }
}
