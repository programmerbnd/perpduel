// Dev wallet: a wagmi connector backed by anvil's ten published test accounts, so every flow can
// be clicked through in a browser with no wallet extension.
//
// These keys are public. Anything they hold on a real chain is gone within seconds, so this
// connector refuses to exist anywhere but a local anvil:
//   1. main.tsx only adds it when the server config says chain 31337 AND VITE_DEV_WALLET=1.
//   2. The factory below throws unless the wagmi config has exactly one chain and it is 31337.
//   3. connect() asks the RPC for its chain id and refuses anything other than 31337.
//   4. Every signature and transaction goes through a client pinned to chain 31337.
import {
  createWalletClient,
  getAddress,
  hexToBigInt,
  http,
  numberToHex,
  SwitchChainError,
  UserRejectedRequestError,
  type Address,
  type Chain,
  type Hex,
  type WalletClient,
  type Transport,
  type Account,
} from 'viem';
import { mnemonicToAccount, type HDAccount } from 'viem/accounts';
import { createConnector } from 'wagmi';
import { ANVIL_CHAIN_ID } from './chains';
import { DEV_WALLET_ID } from './devWalletId';

export { DEV_WALLET_ID };

/** anvil's default mnemonic. Published in the Foundry docs, used by every local dev chain. */
const ANVIL_MNEMONIC = 'test test test test test test test test test test test junk';
const COUNT = 10;

let cached: HDAccount[] | null = null;
function accounts(): HDAccount[] {
  if (!cached) cached = Array.from({ length: COUNT }, (_, addressIndex) => mnemonicToAccount(ANVIL_MNEMONIC, { addressIndex }));
  return cached;
}

/** The ten anvil addresses, in anvil's order. */
export function devWalletAddresses(): Address[] {
  return accounts().map((a) => a.address);
}

interface RpcRequest {
  method: string;
  params?: unknown;
}

export interface DevWalletProvider {
  request(args: RpcRequest): Promise<unknown>;
}

type Properties = {
  /** Switch to another of the ten accounts. */
  selectAccount(index: number): Promise<void>;
  accountIndex(): number;
};

type StorageItem = { 'devWallet.connected': boolean; 'devWallet.index': number };

export interface DevWalletOptions {
  /** The public RPC of the local anvil. */
  rpcUrl: string;
  /** Mock mode only: connect for signatures even when no anvil is running. */
  allowOffline?: boolean;
}

async function rpcChainId(rpcUrl: string): Promise<number | null> {
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }),
    });
    const body = (await res.json()) as { result?: string };
    return typeof body.result === 'string' ? Number(BigInt(body.result)) : null;
  } catch {
    return null;
  }
}

export function devWallet(options: DevWalletOptions) {
  return createConnector<DevWalletProvider, Properties, StorageItem>((config) => {
    const chain = config.chains[0] as Chain;
    if (config.chains.length !== 1 || chain.id !== ANVIL_CHAIN_ID) {
      throw new Error('The dev wallet only exists on a local anvil (chain 31337).');
    }
    let index = 0;
    let connected = false;

    const current = () => accounts()[index];
    const client = (): WalletClient<Transport, Chain, Account> =>
      createWalletClient({ account: current(), chain, transport: http(options.rpcUrl) });

    async function forward(method: string, params: unknown): Promise<unknown> {
      const res = await fetch(options.rpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method, params: params ?? [] }),
      });
      const body = (await res.json()) as { result?: unknown; error?: { message?: string } };
      if (body.error) throw new Error(body.error.message || `${method} failed`);
      return body.result;
    }

    const owns = (a: unknown) => typeof a === 'string' && a.toLowerCase() === current().address.toLowerCase();

    const provider: DevWalletProvider = {
      async request({ method, params }) {
        const p = (Array.isArray(params) ? params : []) as unknown[];
        switch (method) {
          case 'eth_requestAccounts':
          case 'eth_accounts':
            return connected || method === 'eth_requestAccounts' ? [current().address] : [];
          case 'eth_chainId':
            return numberToHex(ANVIL_CHAIN_ID);
          case 'wallet_switchEthereumChain': {
            const want = Number(BigInt((p[0] as { chainId: string }).chainId));
            if (want !== ANVIL_CHAIN_ID) throw new SwitchChainError(new Error('The dev wallet only works on chain 31337.'));
            return null;
          }
          case 'personal_sign': {
            // [message, address]
            if (!owns(p[1])) throw new UserRejectedRequestError(new Error('Not the selected dev account.'));
            return current().signMessage({ message: { raw: p[0] as Hex } });
          }
          case 'eth_signTypedData_v4': {
            // [address, json]
            if (!owns(p[0])) throw new UserRejectedRequestError(new Error('Not the selected dev account.'));
            const data = typeof p[1] === 'string' ? JSON.parse(p[1]) : p[1];
            const { EIP712Domain: _domain, ...types } = data.types as Record<string, unknown>;
            return current().signTypedData({ domain: data.domain, types, primaryType: data.primaryType, message: data.message } as never);
          }
          case 'eth_sendTransaction': {
            const tx = p[0] as { from?: string; to?: Address; data?: Hex; value?: Hex; gas?: Hex };
            if (tx.from && !owns(tx.from)) throw new UserRejectedRequestError(new Error('Not the selected dev account.'));
            return client().sendTransaction({
              to: tx.to,
              data: tx.data,
              value: tx.value ? hexToBigInt(tx.value) : undefined,
              gas: tx.gas ? hexToBigInt(tx.gas) : undefined,
            });
          }
          default:
            return forward(method, params);
        }
      },
    };

    return {
      id: DEV_WALLET_ID,
      name: 'Dev wallet',
      type: 'devWallet',

      async connect<withCapabilities extends boolean = false>() {
        const onChain = await rpcChainId(options.rpcUrl);
        if (onChain !== null && onChain !== ANVIL_CHAIN_ID) {
          throw new Error(`The dev wallet refuses chain ${onChain}. It only works on a local anvil (31337).`);
        }
        if (onChain === null && !options.allowOffline) {
          throw new Error(`No anvil answering at ${options.rpcUrl}. Start it, then connect the dev wallet.`);
        }
        const saved = await config.storage?.getItem('devWallet.index');
        if (typeof saved === 'number' && saved >= 0 && saved < COUNT) index = saved;
        connected = true;
        await config.storage?.setItem('devWallet.connected', true);
        const list = [getAddress(current().address)] as const;
        return { accounts: list, chainId: ANVIL_CHAIN_ID } as unknown as {
          accounts: withCapabilities extends true ? readonly { address: Address; capabilities: Record<string, unknown> }[] : readonly Address[];
          chainId: number;
        };
      },

      async disconnect() {
        connected = false;
        await config.storage?.removeItem('devWallet.connected');
      },

      async getAccounts() {
        return connected ? [getAddress(current().address)] : [];
      },

      async getChainId() {
        return ANVIL_CHAIN_ID;
      },

      async getProvider() {
        return provider;
      },

      /** wagmi signs and sends through this: a local account, so nothing needs an unlocked node. */
      async getClient() {
        return client();
      },

      async isAuthorized() {
        return (await config.storage?.getItem('devWallet.connected')) === true;
      },

      async switchChain({ chainId }) {
        if (chainId !== ANVIL_CHAIN_ID) throw new SwitchChainError(new Error('The dev wallet only works on chain 31337.'));
        return chain;
      },

      async selectAccount(next: number) {
        if (!Number.isInteger(next) || next < 0 || next >= COUNT) return;
        index = next;
        await config.storage?.setItem('devWallet.index', next);
        if (connected) config.emitter.emit('change', { accounts: [getAddress(current().address)] });
      },

      accountIndex() {
        return index;
      },

      onAccountsChanged() {},
      onChainChanged() {},
      onDisconnect() {
        connected = false;
        config.emitter.emit('disconnect');
      },
    };
  });
}
