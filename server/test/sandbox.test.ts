import { describe, expect, it } from 'vitest';
import { assertLocalSandbox, loadConfig, type Config } from '../src/config.js';

describe('retired match worker', () => {
  const local = loadConfig({ MOCK_HL: '1' });
  it('accepts a local mock without external services', () => {
    expect(() => assertLocalSandbox(local)).not.toThrow();
  });

  const unsupported: Partial<Config>[] = [
    { chainId: 99801 }, { chainId: 99901 }, { mockHl: false },
    { rpcUrl: 'http://localhost.example.com' }, { rpcUrl: 'http://127.0.0.1@outside.example' },
    { telegramToken: 'test' }, { tradingEnabled: true }, { eventsEnabled: true }, { revenueSweep: true },
    { builderAddress: '0x0000000000000000000000000000000000000001' },
  ];
  it.each(unsupported)('blocks external or automated settings %j', override => {
    expect(() => assertLocalSandbox({ ...local, ...override })).toThrow(/local Anvil/);
  });

  it('keeps the upstream RPC private and automation disabled by default', () => {
    const cfg = loadConfig({ CHAIN_ID: '99801', RPC_URL: 'https://private.example/rpc' });
    expect(cfg.publicRpcUrl).toBe('https://testnet-rpc.elysium.kinetiq.xyz');
    expect(cfg.revenueSweep || cfg.eventsEnabled).toBe(false);
  });
});
