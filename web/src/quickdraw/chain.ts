// Everything the local Quick Draw page needs to talk to anvil. Dev only: this file is reached
// through a dynamic import that the release build drops.

import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  createWalletClient,
  http,
  parseAbi,
  type Abi,
  type Address,
} from 'viem';
import { mnemonicToAccount } from 'viem/accounts';
import { anvil } from '../lib/chains';

export const RPC = 'http://127.0.0.1:8545';
export const BTC = 0;

// anvil's default mnemonic: public test accounts that exist on every local anvil chain.
const MNEMONIC = 'test test test test test test test test test test test junk';

export const duelAbi = parseAbi([
  'struct Duel { address challenger; address opponent; uint32 asset; bool challengerLong; uint8 status; uint8 outcome; uint32 duration; uint64 acceptBy; uint64 startTime; uint64 endTime; uint64 openPrice; uint64 openCoreBlock; uint64 closePrice; uint64 closeCoreBlock; }',
  'function duelCount() view returns (uint256)',
  'function getDuel(uint256 id) view returns (Duel)',
  'function records(address) view returns (uint32 wins, uint32 losses, uint32 draws)',
  'function settleGrace() view returns (uint32)',
  'function maxStalenessMs() view returns (uint64)',
  'function challenge(address opponent, uint32 asset, bool challengerLong, uint32 duration, uint64 acceptBy) returns (uint256)',
  'function accept(uint256 id)',
  'function cancel(uint256 id)',
  'function settle(uint256 id)',
  'function void(uint256 id)',
  'error BadOpponent()',
  'error BadDuration()',
  'error BadAcceptBy()',
  'error WrongStatus(uint8 actual)',
  'error NotOpponent()',
  'error NotChallenger()',
  'error ChallengeLapsed()',
  'error TooEarly(uint64 endTime)',
  'error TooLate(uint64 settleDeadline)',
  'error NotYetVoidable(uint64 settleDeadline)',
  'error StalePrice(uint64 coreTimeMs, uint256 nowMs)',
  'error MissingPriceTime()',
  'error ZeroPrice()',
  'error SourceDidNotAdvance(uint64 openCoreBlock, uint64 closeCoreBlock)',
  // raised by the price source and passed straight through
  'error PriceUnavailable(uint32 asset)',
]);

export const feedAbi = parseAbi([
  'function quotes(uint32 asset) view returns (uint64 price, uint64 coreBlock, uint64 coreTimeMs)',
  'function down() view returns (bool)',
  'function set(uint32 asset, uint64 price, uint64 coreBlock, uint64 coreTimeMs)',
  'function setDown(bool isDown)',
  'error PriceUnavailable(uint32 asset)',
]);

export const Status = { None: 0, Pending: 1, Live: 2, Settled: 3, Cancelled: 4, Voided: 5 } as const;
export const Outcome = { None: 0, LongWon: 1, ShortWon: 2, Draw: 3 } as const;

export const pub = createPublicClient({ chain: anvil, transport: http(RPC) });

const account = (i: number) => mnemonicToAccount(MNEMONIC, { addressIndex: i });
const wallet = (i: number) => createWalletClient({ account: account(i), chain: anvil, transport: http(RPC) });

/** Seat 0 and 1 are the two players. Seat 2 runs the stand-in market and rings the bell. */
export const SEATS = [wallet(0), wallet(1), wallet(2)] as const;
export const PLAYER_ONE: Address = SEATS[0].account.address;
export const PLAYER_TWO: Address = SEATS[1].account.address;
export const HOUSE = 2;

/** Why the contract said no, in plain words. */
const REASONS: Record<string, string> = {
  PriceUnavailable: 'Blocked: the price feed is down, so the contract has no price to read.',
  StalePrice: 'Blocked: the last price is too old. The contract will not use a stale price.',
  MissingPriceTime: 'Blocked: the price has no timestamp.',
  ZeroPrice: 'Blocked: the feed returned a zero price.',
  SourceDidNotAdvance: 'Blocked: the closing price must come from a later HyperCore block than the opening one.',
  TooEarly: 'Too early: the clock has not run out yet.',
  TooLate: 'Too late: the grace period is over. This duel can only be voided.',
  NotYetVoidable: 'Not yet: the duel can still be settled.',
  ChallengeLapsed: 'This challenge has lapsed.',
  NotOpponent: 'Only the named opponent can accept.',
  NotChallenger: 'Only the challenger can withdraw.',
  WrongStatus: 'That move is not allowed at this point in the duel.',
};

export function reason(e: unknown): string {
  if (e instanceof BaseError) {
    const reverted = e.walk((x) => x instanceof ContractFunctionRevertedError);
    if (reverted instanceof ContractFunctionRevertedError) {
      const name = reverted.data?.errorName;
      if (name) return REASONS[name] ?? `The contract refused: ${name}.`;
    }
    if (/fetch failed|HTTP request failed|ECONNREFUSED/i.test(e.message)) {
      return 'No local chain on 127.0.0.1:8545. Start it with: npm run quickdraw:chain';
    }
    return e.shortMessage;
  }
  return e instanceof Error ? e.message : String(e);
}

/** One transaction at a time per seat, so nonces never collide with the market ticker. */
const queues: Promise<unknown>[] = [Promise.resolve(), Promise.resolve(), Promise.resolve()];

export function send(seat: number, address: Address, abi: Abi, functionName: string, args: readonly unknown[]): Promise<void> {
  const run = async () => {
    const w = SEATS[seat];
    // simulate first so a refusal comes back as a named contract error
    const { request } = await pub.simulateContract({ account: w.account, address, abi, functionName, args });
    const hash = await w.writeContract(request);
    await pub.waitForTransactionReceipt({ hash });
  };
  const next = queues[seat].then(run, run);
  queues[seat] = next.catch(() => undefined);
  return next;
}
