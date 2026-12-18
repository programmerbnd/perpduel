import { randomBytes } from 'node:crypto';
import { getAddress, isAddress, verifyMessage } from 'viem';
import type { Store } from './db.js';

export const LINK_CODE_TTL_MS = 15 * 60_000;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I

/** Codes are case-insensitive. Both sides sign and verify the uppercase form. */
export const normalizeCode = (code: string): string => code.trim().toUpperCase();

/** The message the web app asks the wallet to sign. */
export function linkMessage(code: string): string {
  return `PerpDuel link: ${normalizeCode(code)}`;
}

export function newLinkCode(): string {
  const bytes = randomBytes(8);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

export function createLinkCode(store: Store, tgId: number): string {
  const code = newLinkCode();
  store.saveLinkCode(code, tgId);
  return code;
}

export class LinkError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

type Verify1271 = (p: { address: `0x${string}`; message: string; signature: `0x${string}` }) => Promise<boolean>;

/**
 * Binds a Telegram user to the address that signed `PerpDuel link: <code>`.
 * EOAs are checked locally. `verifyOnChain` is an optional fallback for contract wallets.
 */
export async function completeLink(
  store: Store,
  body: { code?: unknown; address?: unknown; signature?: unknown },
  verifyOnChain?: Verify1271,
  nowMs: number = Date.now(),
): Promise<{ tgId: number; username: string | null; address: string }> {
  const rawCode = typeof body.code === 'string' ? body.code.trim() : '';
  const code = normalizeCode(rawCode);
  const address = typeof body.address === 'string' ? body.address.trim() : '';
  const signature = typeof body.signature === 'string' ? body.signature.trim() : '';
  if (!code || !isAddress(address) || !/^0x[0-9a-fA-F]+$/.test(signature)) {
    throw new LinkError('code, address and signature are required');
  }
  const row = store.linkCode(code);
  if (!row) throw new LinkError('That link code is not valid. Send /link to the bot for a new one.', 404);
  if (nowMs - row.created_ms > LINK_CODE_TTL_MS) {
    store.deleteLinkCode(code);
    throw new LinkError('That link code expired. Send /link to the bot for a new one.', 410);
  }
  const addr = getAddress(address);
  const sig = signature as `0x${string}`;
  // The normalised message first. A client that built the message itself from the code as it
  // appeared in its url (any case) is accepted too: the code is the secret, not its casing.
  const messages = [...new Set([linkMessage(code), `PerpDuel link: ${rawCode}`, `PerpDuel link: ${rawCode.toLowerCase()}`])];
  let ok = false;
  for (const message of messages) {
    try {
      ok = await verifyMessage({ address: addr, message, signature: sig });
    } catch {
      ok = false;
    }
    if (!ok && verifyOnChain) {
      try {
        ok = await verifyOnChain({ address: addr, message, signature: sig });
      } catch {
        ok = false;
      }
    }
    if (ok) break;
  }
  if (!ok) throw new LinkError('Signature does not match that address.', 401);
  store.deleteLinkCode(code);
  store.linkUser(row.tg_id, addr);
  return { tgId: row.tg_id, username: store.user(row.tg_id)?.username ?? null, address: addr.toLowerCase() };
}
