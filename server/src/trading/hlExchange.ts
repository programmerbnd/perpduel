import { ExchangeClient, HttpTransport, InfoClient } from '@nktkas/hyperliquid';
import { privateKeyToAccount } from 'viem/accounts';
import { TtlCache } from '../util/queue.js';
import type { AssetInfo, OrderParams } from './orders.js';
import type { HlExchange, OrderStatus } from './service.js';

/** HlExchange backed by @nktkas/hyperliquid. HL_TESTNET=1 switches endpoints. */
export class NktkasExchange implements HlExchange {
  private transport: HttpTransport;
  private info: InfoClient;
  private metaCache = new TtlCache<AssetInfo[]>(5 * 60_000);

  constructor(opts: { testnet: boolean }) {
    this.transport = new HttpTransport({ isTestnet: opts.testnet });
    this.info = new InfoClient({ transport: this.transport });
  }

  universe(): Promise<AssetInfo[]> {
    return this.metaCache.get('meta', async () => {
      const meta = await this.info.meta();
      return meta.universe
        .map((u, index) => ({ index, name: u.name, szDecimals: u.szDecimals, maxLeverage: u.maxLeverage, delisted: u.isDelisted === true }))
        .filter((u) => !u.delisted)
        .map(({ delisted: _d, ...u }) => u);
    });
  }

  mids(): Promise<Record<string, string>> {
    return this.info.allMids();
  }

  async positionSize(address: string, coin: string): Promise<number> {
    const st = await this.info.clearinghouseState({ user: address as `0x${string}` });
    const p = st.assetPositions.find((x) => x.position.coin === coin);
    return p ? Number(p.position.szi) : 0;
  }

  async agentApproved(address: string, agent: string): Promise<boolean> {
    const agents = await this.info.extraAgents({ user: address as `0x${string}` });
    const now = Date.now();
    return agents.some((a) => a.address.toLowerCase() === agent.toLowerCase() && (a.validUntil === null || a.validUntil > now));
  }

  maxBuilderFee(address: string, builder: string): Promise<number> {
    return this.info.maxBuilderFee({ user: address as `0x${string}`, builder: builder as `0x${string}` });
  }

  private client(agentKey: `0x${string}`): ExchangeClient {
    return new ExchangeClient({ transport: this.transport, wallet: privateKeyToAccount(agentKey) });
  }

  async updateLeverage(agentKey: `0x${string}`, asset: number, leverage: number): Promise<void> {
    await this.client(agentKey).updateLeverage({ asset, isCross: true, leverage });
  }

  async order(agentKey: `0x${string}`, params: OrderParams): Promise<OrderStatus> {
    const res = await this.client(agentKey).order(params);
    const st = res.response.data.statuses[0];
    if (st && typeof st === 'object') {
      if ('filled' in st) return { kind: 'filled', totalSz: st.filled.totalSz, avgPx: st.filled.avgPx };
      if ('resting' in st) return { kind: 'resting' };
      const err = (st as { error?: unknown }).error;
      if (typeof err === 'string') return { kind: 'error', message: err };
    }
    return { kind: 'error', message: 'order was not filled' };
  }
}
