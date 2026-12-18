import { DEFAULT_RPC } from './chains.js';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SERVER_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export interface Deployment {
  chainId: number;
  usdc: `0x${string}`;
  clans: `0x${string}`;
  scoreSource: `0x${string}`;
  arena: `0x${string}`;
  prizeVault: `0x${string}`;
  deployBlock: number;
  /** True when usdc is the free-mint MockUSDC (anvil, testnet). */
  mockUsdc?: boolean;
}

export interface Config {
  rpcUrl: string;
  chainId: number;
  deploymentFile: string;
  operatorKey: `0x${string}` | null;
  telegramToken: string | null;
  botUsername: string;
  webUrl: string;
  port: number;
  dbPath: string;
  mockHl: boolean;
  devBot: boolean;
  startDelaySec: number;
  minEquityUsd: number;
  tradingEnabled: boolean;
  agentKeySecret: string | null;
  builderAddress: `0x${string}` | null;
  builderFeeTenthsBps: number;
  hlTestnet: boolean;
  adminTgIds: number[];
  indexerIntervalMs: number;
  logRange: number;
  scorerIntervalMs: number;
  boardIntervalSec: number;
  feedIntervalSec: number;
  createCooldownSec: number;
  /** Browser RPC defaults to the chain's public endpoint, independent of the worker. */
  publicRpcUrl: string;
  /** Start equity a player needs for a match to be rated. */
  minRatedEquityUsd: number;
  /** Global kill switch for automatic vault events and bounties. */
  eventsEnabled: boolean;
  eventLeadMin: number;
  /** Sweep operator-wallet USDC into the vault. */
  revenueSweep: boolean;
  /** USDC base units always left on the operator wallet. */
  operatorUsdcReserve: bigint;
  /** Smallest sweep, USDC base units. */
  sweepMinUsdc: bigint;
  /** Lowercase addresses whose USDC transfers to the operator are token fee revenue. */
  tokenFeeSenders: string[];
  flywheelIntervalMs: number;
}

type Env = Record<string, string | undefined>;

const flag = (v: string | undefined) => v === '1' || v === 'true';

function int(env: Env, key: string, def: number): number {
  const raw = env[key];
  if (raw === undefined || raw === '') return def;
  const n = Number(raw);
  if (!Number.isFinite(n)) throw new Error(`${key} must be a number`);
  return n;
}

/** "25" or "2.5" USDC to base units. */
function usdc(env: Env, key: string, def: string): bigint {
  const raw = (env[key] ?? '').trim() || def;
  const m = /^(\d{1,12})(?:\.(\d{1,6}))?$/.exec(raw);
  if (!m) throw new Error(`${key} must be a USDC amount like 25 or 2.5`);
  return BigInt(m[1]) * 1_000_000n + BigInt((m[2] ?? '').padEnd(6, '0') || '0');
}

function hexOrNull(v: string | undefined, bytes: number, name: string): `0x${string}` | null {
  if (!v) return null;
  const s = v.startsWith('0x') ? v : `0x${v}`;
  if (!new RegExp(`^0x[0-9a-fA-F]{${bytes * 2}}$`).test(s)) throw new Error(`${name} is not a ${bytes} byte hex value`);
  return s as `0x${string}`;
}

/** Loads server/.env when present. Real env vars win. */
export function loadDotEnv(): void {
  const file = resolve(SERVER_ROOT, '.env');
  if (existsSync(file)) process.loadEnvFile(file);
}

export function loadConfig(env: Env = process.env): Config {
  const chainId = int(env, 'CHAIN_ID', 31337);
  const depRaw = env.DEPLOYMENT_FILE || `../deployments/${chainId}.json`;
  const tradingEnabled = flag(env.TRADING_ENABLED);
  const agentKeySecret = env.AGENT_KEY_SECRET || null;
  const builderAddress = hexOrNull(env.BUILDER_ADDRESS, 20, 'BUILDER_ADDRESS');
  const builderFeeTenthsBps = int(env, 'BUILDER_FEE_TENTHS_BPS', 50);
  if (tradingEnabled) {
    if (!agentKeySecret || agentKeySecret.length < 16) {
      throw new Error('TRADING_ENABLED=1 needs AGENT_KEY_SECRET (16+ chars)');
    }
    if (builderFeeTenthsBps < 0 || builderFeeTenthsBps > 100) {
      throw new Error('BUILDER_FEE_TENTHS_BPS must be 0..100 (Hyperliquid caps perp builder fees at 10 bps)');
    }
  }
  return {
    rpcUrl: env.RPC_URL || 'http://127.0.0.1:8545',
    chainId,
    deploymentFile: isAbsolute(depRaw) ? depRaw : resolve(SERVER_ROOT, depRaw),
    operatorKey: hexOrNull(env.OPERATOR_PRIVATE_KEY, 32, 'OPERATOR_PRIVATE_KEY'),
    telegramToken: env.TELEGRAM_BOT_TOKEN || null,
    botUsername: (env.BOT_USERNAME || '').replace(/^@/, ''),
    webUrl: (env.WEB_URL || 'http://localhost:5490').replace(/\/+$/, ''),
    port: int(env, 'PORT', 8790),
    dbPath: env.DB_PATH || resolve(SERVER_ROOT, 'perpduel.sqlite'),
    mockHl: flag(env.MOCK_HL),
    devBot: flag(env.DEV_BOT),
    startDelaySec: int(env, 'START_DELAY_SEC', 300),
    minEquityUsd: int(env, 'MIN_EQUITY_USD', 10),
    tradingEnabled,
    agentKeySecret,
    builderAddress,
    builderFeeTenthsBps,
    hlTestnet: flag(env.HL_TESTNET),
    adminTgIds: (env.ADMIN_TG_IDS || '')
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n !== 0),
    indexerIntervalMs: int(env, 'INDEXER_INTERVAL_MS', 2000),
    logRange: int(env, 'LOG_RANGE', 500),
    scorerIntervalMs: int(env, 'SCORER_INTERVAL_MS', 3000),
    boardIntervalSec: int(env, 'BOARD_INTERVAL_SEC', 60),
    feedIntervalSec: int(env, 'FEED_INTERVAL_SEC', 30),
    createCooldownSec: int(env, 'CREATE_COOLDOWN_SEC', 15),
    publicRpcUrl: env.PUBLIC_RPC_URL || DEFAULT_RPC[chainId] || '',
    minRatedEquityUsd: int(env, 'MIN_RATED_EQUITY_USD', 100),
    eventsEnabled: flag(env.EVENTS_ENABLED),
    eventLeadMin: Math.max(5, int(env, 'EVENT_LEAD_MIN', 60)),
    revenueSweep: flag(env.REVENUE_SWEEP),
    operatorUsdcReserve: usdc(env, 'OPERATOR_USDC_RESERVE', '0'),
    sweepMinUsdc: usdc(env, 'SWEEP_MIN_USDC', '1'),
    tokenFeeSenders: (env.TOKEN_FEE_SENDERS || '')
      .split(',')
      .map((a) => a.trim().toLowerCase())
      .filter((a) => /^0x[0-9a-f]{40}$/.test(a)),
    flywheelIntervalMs: Math.max(2000, int(env, 'FLYWHEEL_INTERVAL_MS', 15_000)),
  };
}

export function loadDeployment(cfg: Pick<Config, 'deploymentFile' | 'chainId'>): Deployment {
  if (!existsSync(cfg.deploymentFile)) {
    throw new Error(`Deployment file not found: ${cfg.deploymentFile}. Deploy the contracts first.`);
  }
  const d = JSON.parse(readFileSync(cfg.deploymentFile, 'utf8')) as Deployment;
  for (const k of ['usdc', 'clans', 'scoreSource', 'arena', 'prizeVault'] as const) {
    if (!/^0x[0-9a-fA-F]{40}$/.test(String(d[k]))) throw new Error(`Deployment file is missing ${k}`);
  }
  if (Number(d.chainId) !== cfg.chainId) {
    throw new Error(`Deployment is for chain ${d.chainId} but CHAIN_ID is ${cfg.chainId}`);
  }
  return { ...d, chainId: Number(d.chainId), deployBlock: Number(d.deployBlock), mockUsdc: d.mockUsdc === true };
}

// The previous Arena requires player funds. Keep the legacy worker confined to
// offline fixtures and a local development chain until it has a new match model.
export function assertLocalSandbox(cfg: Config): void {
  const localRpc = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::[0-9]+)?\/?$/i;
  if (cfg.chainId !== 31337 || !localRpc.test(cfg.rpcUrl) || !cfg.mockHl ||
      cfg.telegramToken || cfg.tradingEnabled || cfg.eventsEnabled || cfg.revenueSweep || cfg.builderAddress) {
    throw new Error('Legacy Arena is restricted to local Anvil with mock data and no external integrations or automation. Use web/ for practice.');
  }
}
