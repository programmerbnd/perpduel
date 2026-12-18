import { BaseError, ContractFunctionRevertedError, UserRejectedRequestError } from 'viem';

const REVERTS: Record<string, string> = {
  NoSuchMatch: 'That match does not exist.',
  NotOpen: 'This match is already settled or voided.',
  AlreadyStarted: 'The match has started. Entries and exits are closed.',
  NotOver: 'The match is not over yet.',
  AlreadyJoined: 'You are already in this match.',
  NotJoined: 'You are not in this match.',
  Full: 'No seats left.',
  BadParams: 'The contract rejected those values. The match may have just ended.',
  WrongClan: 'Only members of the two clans can join this war.',
  ScoresNotFinal: 'Scores are not final yet.',
  TooEarlyToVoid: 'Too early to void. A match can be voided one day after it ends.',
  NothingToClaim: 'Nothing to claim.',
  TransferFailed: 'The USDC transfer failed.',
  NotLeader: 'Only the clan leader can do that.',
  BadName: 'Clan names are 3 to 20 characters: a-z, 0-9 and underscore.',
  NameTaken: 'That clan name is taken.',
  AlreadyInClan: 'You are already in a clan. Leave it first.',
  NotInClan: 'You are not in a clan.',
  NoSuchClan: 'That clan does not exist.',
  NotInvited: 'This clan is invite only and you have no invite.',
  ClanFull: 'This clan is full.',
  LeaderMustHandOver: 'Hand the leader role to another member before leaving.',
  NotMember: 'That address is not a member of your clan.',
};

/** Turn anything thrown by a wallet, viem or the API into one plain sentence. */
export function friendlyError(e: unknown): string {
  if (e instanceof BaseError) {
    if (e.walk((x) => x instanceof UserRejectedRequestError)) return 'Rejected in the wallet.';
    const revert = e.walk((x) => x instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) {
      const name = revert.data?.errorName;
      if (name && REVERTS[name]) return REVERTS[name];
      if (name) return `Transaction would fail: ${name}.`;
      if (revert.reason) return `Transaction would fail: ${revert.reason}.`;
      // MockUSDC and similar tokens revert with a bare panic on a short balance or allowance.
      return 'Transaction would fail. Check your USDC balance.';
    }
    return e.shortMessage || e.message;
  }
  if (e instanceof Error) return e.message;
  return 'Something went wrong.';
}

export function isNotFound(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { status?: number }).status === 404;
}
