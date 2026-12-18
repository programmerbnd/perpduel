export interface Update {
  chatId: number;
  chatType: 'private' | 'group';
  from: { id: number; username?: string | null };
  text: string;
  /** Users mentioned in the message, when the transport can resolve them. */
  mentions?: { id?: number; username?: string }[];
  /** Set by the transport when the sender is an admin of this group. */
  isAdmin?: boolean;
  /** Group title, when the transport knows it. */
  chatTitle?: string;
}

export interface Reply {
  chatId: number;
  text: string;
}
