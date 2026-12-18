// Historical paid-match UI. Only loaded by the local mock development mode.
import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { createConfig, http, WagmiProvider, type CreateConnectorFn } from 'wagmi';
import { injected, walletConnect } from 'wagmi/connectors';
import '@fontsource-variable/inter/index.css';
import './styles.css';
import { api, API_URL, MOCK_API } from './api/client';
import { ConfigContext } from './api/hooks';
import type { ApiConfig } from './api/types';
import { ANVIL_CHAIN_ID, chainFor, publicRpc } from './lib/chains';
import { App } from './App';
import { BRAND } from './brand';
import { BrandMark } from './components/Pixel';

document.title = BRAND.name;

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 4_000, retry: 1 } },
});

const WC_PROJECT_ID = (import.meta.env.VITE_WC_PROJECT_ID as string | undefined)?.trim() || '';

function devWalletAllowed(cfg: ApiConfig): boolean {
  return import.meta.env.VITE_DEV_WALLET === '1' && cfg.chainId === ANVIL_CHAIN_ID && cfg.devWallet !== false;
}

/** Loads /api/config, then builds the wagmi config for the one chain the server is on. */
async function boot() {
  const cfg = await api.config();
  const chain = chainFor(cfg);
  const rpc = publicRpc(cfg);
  const connectors: CreateConnectorFn[] = [injected()];
  if (devWalletAllowed(cfg)) {
    // Loaded on demand so the published test keys never ship in a production bundle path that runs.
    const { devWallet } = await import('./lib/devWallet');
    connectors.push(devWallet({ rpcUrl: rpc, allowOffline: MOCK_API }) as CreateConnectorFn);
  }
  if (WC_PROJECT_ID) {
    connectors.push(
      walletConnect({
        projectId: WC_PROJECT_ID,
        showQrModal: true,
        metadata: { name: BRAND.name, description: BRAND.tagline, url: window.location.origin, icons: [] },
      }) as CreateConnectorFn,
    );
  }
  const wagmi = createConfig({
    chains: [chain],
    connectors,
    transports: { [chain.id]: http(rpc || undefined) },
  });
  return { cfg, wagmi };
}

// Built once per page load. A refetch of every query after a transaction must not rebuild the
// wagmi config, or the wallet would drop its connection.
let booted: ReturnType<typeof boot> | null = null;
function bootOnce() {
  booted ??= boot().catch((e) => {
    booted = null;
    throw e;
  });
  return booted;
}

function ConfigGate({ children }: { children: ReactNode }) {
  const q = useQuery({ queryKey: ['boot'], queryFn: bootOnce, staleTime: Infinity, gcTime: Infinity, retry: 2 });
  if (!q.data) {
    return (
      <div className="boot">
        <p className="boot-brand">
          <BrandMark px={3} />
          {BRAND.name}
        </p>
        {q.isError ? (
          <>
            <p>Cannot reach the {BRAND.name} server{MOCK_API ? '' : ` at ${API_URL}`}.</p>
            <button type="button" className="btn btn-accent" onClick={() => void q.refetch()}>
              Try again
            </button>
          </>
        ) : (
          <p className="dim">Loading...</p>
        )}
      </div>
    );
  }
  return (
    <ConfigContext.Provider value={q.data.cfg}>
      <WagmiProvider config={q.data.wagmi}>{children}</WagmiProvider>
    </ConfigContext.Provider>
  );
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ConfigGate>
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <App />
        </BrowserRouter>
      </ConfigGate>
    </QueryClientProvider>
  </StrictMode>,
);
