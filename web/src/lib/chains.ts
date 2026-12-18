import { defineChain, type Chain } from 'viem';

// Defined by hand on purpose. viem's `elysiumTestnet` export is a different chain.

export const anvil = defineChain({
  id: 31337,
  name: 'Anvil',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: ['http://127.0.0.1:8545'] } },
  testnet: true,
});

export const elysiumTestnetChain = defineChain({
  id: 99801,
  name: 'Elysium Testnet',
  nativeCurrency: { name: 'HYPE', symbol: 'HYPE', decimals: 18 },
  rpcUrls: { default: { http: ['https://testnet-rpc.elysium.kinetiq.xyz'] } },
  testnet: true,
});

export const elysiumMainnetChain = defineChain({
  id: 99901,
  name: 'Elysium',
  nativeCurrency: { name: 'HYPE', symbol: 'HYPE', decimals: 18 },
  rpcUrls: { default: { http: ['https://rpc.elysium.kinetiq.xyz'] } },
});

const KNOWN: Chain[] = [anvil, elysiumTestnetChain, elysiumMainnetChain];

export const ANVIL_CHAIN_ID = 31337;

/**
 * The RPC the browser uses for reads and hands to wallets when adding the chain: the server's
 * `publicRpcUrl`, or the chain's well-known public endpoint. Never the server's own `rpcUrl`,
 * which may carry a private key in the path.
 */
export function publicRpc(cfg: { chainId: number; publicRpcUrl?: string }): string {
  return cfg.publicRpcUrl || KNOWN.find((c) => c.id === cfg.chainId)?.rpcUrls.default.http[0] || '';
}

/** The chain the server says we are on, with the public RPC url. */
export function chainFor(cfg: { chainId: number; publicRpcUrl?: string }): Chain {
  const known = KNOWN.find((c) => c.id === cfg.chainId);
  const rpcUrls = { default: { http: [publicRpc(cfg)] } };
  if (known) return { ...known, rpcUrls };
  return defineChain({
    id: cfg.chainId,
    name: `Chain ${cfg.chainId}`,
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
    rpcUrls,
  });
}
