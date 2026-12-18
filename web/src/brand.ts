// The one place the product name lives. Rename it here.
// (The signed wallet-link message in pages/Link.tsx is protocol text the server rebuilds, not branding.)
export const BRAND = {
  name: 'PerpDuel',
  tagline: 'PvP for perps.',
  /** Link to the Telegram bot, or null when the server has no bot configured. */
  botLink: (botUsername: string | null | undefined): string | null => (botUsername ? `https://t.me/${botUsername}` : null),
} as const;
