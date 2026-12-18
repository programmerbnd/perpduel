import { useCallback, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Address, Hash, TransactionReceipt } from 'viem';
import { usePublicClient, useWriteContract } from 'wagmi';
import { api } from '../api/client';
import { useAppConfig } from '../api/hooks';
import { friendlyError } from './errors';

export interface TxState {
  busy: boolean;
  /** What is happening right now, e.g. "Approve USDC: confirm in your wallet". */
  step: string | null;
  error: string | null;
  done: string | null;
}

const IDLE: TxState = { busy: false, step: null, error: null, done: null };

/** Contract addresses from the server config, typed for viem. */
export function useAddrs() {
  const cfg = useAppConfig();
  return {
    chainId: cfg.chainId,
    usdc: cfg.addresses.usdc as Address,
    arena: cfg.addresses.arena as Address,
    clans: cfg.addresses.clans as Address,
    prizeVault: cfg.addresses.prizeVault as Address,
    mockUsdc: cfg.mockUsdc === true || cfg.chainId === 31337,
  };
}

const INDEX_TIMEOUT_MS = 15_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Resolves once the server's indexer has processed `block` (GET /health indexedBlock), or after
 * 15 s. Without this the page would refetch before the server knows about the transaction and
 * show the old state.
 */
export async function waitIndexed(block: bigint): Promise<boolean> {
  const until = Date.now() + INDEX_TIMEOUT_MS;
  for (;;) {
    try {
      const h = await api.health();
      // A server that does not report its indexed block cannot be waited on.
      if (typeof h.indexedBlock !== 'number') {
        await sleep(1_500);
        return false;
      }
      if (BigInt(h.indexedBlock) >= block) return true;
    } catch {
      // keep trying until the timeout
    }
    if (Date.now() >= until) return false;
    await sleep(700);
  }
}

/**
 * Runs one or more wallet transactions as a single user action, waits for each receipt, waits
 * for the indexer to reach the last receipt's block, then refreshes every query (API and
 * on-chain reads).
 */
export function useTx() {
  const cfg = useAppConfig();
  const client = usePublicClient({ chainId: cfg.chainId });
  const { writeContractAsync } = useWriteContract();
  const qc = useQueryClient();
  const [state, setState] = useState<TxState>(IDLE);
  const lastBlock = useRef<bigint | null>(null);

  const send = useCallback(
    async (label: string, submit: () => Promise<Hash>): Promise<TransactionReceipt> => {
      if (!client) throw new Error('No RPC client for this chain.');
      setState({ busy: true, step: `${label}: confirm in your wallet`, error: null, done: null });
      const hash = await submit();
      setState({ busy: true, step: `${label}: waiting for confirmation`, error: null, done: null });
      const receipt = await client.waitForTransactionReceipt({ hash });
      if (lastBlock.current === null || receipt.blockNumber > lastBlock.current) lastBlock.current = receipt.blockNumber;
      if (receipt.status !== 'success') throw new Error(`${label} failed on chain.`);
      return receipt;
    },
    [client],
  );

  const run = useCallback(
    async (fn: () => Promise<string | void>) => {
      setState({ busy: true, step: 'Starting', error: null, done: null });
      lastBlock.current = null;
      let done: string | null = null;
      let error: string | null = null;
      try {
        done = (await fn()) || 'Done.';
      } catch (e) {
        error = friendlyError(e);
      }
      if (lastBlock.current !== null) {
        setState({ busy: true, step: 'Confirmed. Waiting for the server to catch up', error: null, done: null });
        await waitIndexed(lastBlock.current);
      }
      await qc.invalidateQueries();
      setState({ busy: false, step: null, error, done });
      return error === null;
    },
    [qc],
  );

  return { state, send, run, write: writeContractAsync, client, reset: () => setState(IDLE) };
}
