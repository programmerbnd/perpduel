import { defineChain, type Chain } from 'viem';

// Defined by hand on purpose. viem's `elysiumTestnet` export is a different chain.
export function chainFor(chainId: number, rpcUrl: string): Chain {
  const rpcUrls = { default: { http: [rpcUrl] } };
  switch (chainId) {
    case 31337:
      return defineChain({
        id: 31337,
        name: 'Anvil',
        nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
        rpcUrls,
      });
    case 99801:
      return defineChain({
        id: 99801,
        name: 'Elysium Testnet',
        nativeCurrency: { name: 'HYPE', symbol: 'HYPE', decimals: 18 },
        rpcUrls,
        testnet: true,
      });
    case 99901:
      return defineChain({
        id: 99901,
        name: 'Elysium',
        nativeCurrency: { name: 'HYPE', symbol: 'HYPE', decimals: 18 },
        rpcUrls,
      });
    default:
      throw new Error(`Unsupported CHAIN_ID ${chainId}. Use 31337, 99801 or 99901.`);
  }
}

export const DEFAULT_RPC: Record<number, string> = {
  31337: 'http://127.0.0.1:8545',
  99801: 'https://testnet-rpc.elysium.kinetiq.xyz',
  99901: 'https://rpc.elysium.kinetiq.xyz',
};
