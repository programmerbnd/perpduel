import { Announcer, OutboxPump, type Transport } from './announcer.js';
import { Api } from './api.js';
import { Boards } from './boards.js';
import { Bot } from './bot/core.js';
import { TelegramAdapter } from './bot/telegram.js';
import { ViemChain } from './chain.js';
import { OutflowBudget } from './budget.js';
import { assertLocalSandbox, loadConfig, loadDeployment, loadDotEnv } from './config.js';
import { Store } from './db.js';
import { EventScheduler } from './events.js';
import { TradeFeed } from './feed.js';
import { Flywheel } from './flywheel.js';
import { Game } from './game/service.js';
import { LiveTracker } from './live.js';
import { MockHl } from './hl/mock.js';
import { RealHl } from './hl/real.js';
import type { HlSource } from './hl/types.js';
import { Indexer } from './indexer.js';
import { Scorer } from './scorer.js';
import { Stats } from './stats.js';
import { NktkasExchange } from './trading/hlExchange.js';
import { TradingService } from './trading/service.js';
import { prizeVaultAbi, scoreSourceAbi } from './abis.js';

const log = (msg: string): void => console.log(`${new Date().toISOString()} ${msg}`);
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Runs fn forever with a pause between runs. Never overlaps itself, never dies on an error. */
function loop(name: string, ms: number, fn: () => Promise<unknown>): () => void {
  let stopped = false;
  let lastErr = '';
  void (async () => {
    while (!stopped) {
      try {
        await fn();
        lastErr = '';
      } catch (e) {
        const msg = (e as Error).message;
        if (msg !== lastErr) log(`${name}: ${msg}`);
        lastErr = msg;
      }
      await sleep(ms);
    }
  })();
  return () => {
    stopped = true;
  };
}

async function main(): Promise<void> {
  loadDotEnv();
  const cfg = loadConfig();
  assertLocalSandbox(cfg);
  const dep = loadDeployment(cfg);
  const store = new Store(cfg.dbPath);
  const chain = new ViemChain(cfg, dep);

  const rpcChainId = await chain.pub.getChainId();
  if (rpcChainId !== cfg.chainId) throw new Error(`RPC is chain ${rpcChainId} but CHAIN_ID is ${cfg.chainId}`);

  const hl: HlSource = cfg.mockHl ? new MockHl() : new RealHl({ testnet: cfg.hlTestnet });
  const boards = new Boards(store, hl, chain, cfg.minEquityUsd);
  const stats = new Stats(hl);
  const trading =
    cfg.tradingEnabled && cfg.agentKeySecret
      ? new TradingService(store, new NktkasExchange({ testnet: cfg.hlTestnet }), {
          agentKeySecret: cfg.agentKeySecret,
          builderAddress: cfg.builderAddress,
          builderFeeTenthsBps: cfg.builderFeeTenthsBps,
          hlTestnet: cfg.hlTestnet,
        })
      : null;

  let botUsername = cfg.botUsername;
  const botCfg = {
    webUrl: cfg.webUrl,
    startDelaySec: cfg.startDelaySec,
    adminTgIds: cfg.adminTgIds,
    createCooldownSec: cfg.createCooldownSec,
    tradingEnabled: cfg.tradingEnabled,
    botUsername: botUsername || undefined,
    eventsEnabled: cfg.eventsEnabled,
    minRatedEquityUsd: cfg.minRatedEquityUsd,
  };
  const game = new Game(store, { minRatedEquityUsd: cfg.minRatedEquityUsd, mockHl: cfg.mockHl }, hl, log);
  const budget = new OutflowBudget(store);
  const events = new EventScheduler(store, chain, game, budget, cfg, log);
  const flywheel = new Flywheel(store, chain, hl, cfg, game, log);
  const bot = new Bot({ store, chain, hl, boards, stats, game, cfg: botCfg, trader: trading, log });

  let transport: Transport | null = null;
  let telegram: TelegramAdapter | null = null;
  if (cfg.telegramToken) {
    telegram = new TelegramAdapter(cfg.telegramToken, bot, log);
    botUsername = await telegram.start();
    botCfg.botUsername = botUsername;
    transport = telegram;
    log(`telegram: running as @${botUsername}`);
  } else {
    log('telegram: no TELEGRAM_BOT_TOKEN, bot transport is off');
  }

  const announcer = new Announcer(store, boards, chain, cfg, log, game);
  const live = new LiveTracker(store, boards, hl, chain, { minPollSec: cfg.mockHl ? 2 : 10 }, log);
  const indexer = new Indexer(
    store,
    chain,
    { deployBlock: dep.deployBlock, range: Math.max(1, cfg.logRange), now: () => chain.now() },
    { joined: (id, addr, now) => announcer.joined(id, addr, now) },
    log,
  );
  const scorer = new Scorer(store, chain, hl, cfg, log);
  const feed = new TradeFeed(store, hl, log);
  const pump = new OutboxPump(store, transport, log);

  if (chain.hasOperator()) {
    const op = chain.operatorAddress()!;
    const isScorer = (await chain.pub.readContract({
      address: dep.scoreSource,
      abi: scoreSourceAbi,
      functionName: 'isScorer',
      args: [op],
    })) as boolean;
    log(`operator: ${op}${isScorer ? '' : ' (WARNING: not a scorer on the score source, posting will fail)'}`);
    const isVaultOp = (await chain.pub.readContract({ address: dep.prizeVault, abi: prizeVaultAbi, functionName: 'isOperator', args: [op] })) as boolean;
    if (cfg.eventsEnabled && !isVaultOp) log('events: WARNING: the operator is not a vault operator, automatic events and bounties cannot be funded');
  } else {
    log('operator: no OPERATOR_PRIVATE_KEY, running read-only (no match creation, no scoring)');
  }

  const api = new Api({
    cfg,
    dep,
    store,
    chain,
    hl,
    boards,
    stats,
    bot,
    game,
    events,
    flywheel,
    budget,
    trading,
    botUsername: () => botUsername,
    verifyOnChain: (p) => chain.pub.verifyMessage(p),
    health: () => ({ chainId: cfg.chainId, indexedBlock: indexer.cursor(), mockHl: cfg.mockHl }),
    log,
  });
  await game.boot();
  await api.listen();
  log(`api: http://localhost:${cfg.port} (chain ${cfg.chainId}, arena ${dep.arena})`);
  if (cfg.mockHl) log('hl: MOCK_HL=1, Hyperliquid is faked. POST /dev/hl/:address to move equity');
  if (cfg.devBot) log('dev: DEV_BOT=1, POST /dev/bot, POST /dev/link and GET /dev/outbox are open');
  if (cfg.tradingEnabled) log(`trading: ON (${cfg.hlTestnet ? 'testnet' : 'mainnet'})`);
  log(`flywheel: fee collection ON, revenue sweep ${cfg.revenueSweep ? 'ON' : 'OFF'}, events ${cfg.eventsEnabled ? 'ON' : 'OFF'}`);

  const stops = [
    loop('indexer', cfg.indexerIntervalMs, async () => {
      await indexer.tick();
      for (const id of store.matchesMissingFee()) store.setMatch(id, { fee_bps: (await chain.getMatch(id)).feeBps });
      const now = await chain.now();
      game.roll(now);
      await game.applyPending(now);
      await announcer.finals();
    }),
    loop('scorer', cfg.scorerIntervalMs, async () => {
      await scorer.tick();
      await events.tick();
    }),
    loop('announcer', 3000, async () => {
      await announcer.tick();
      await live.tick();
    }),
    loop('flywheel', cfg.flywheelIntervalMs, () => flywheel.tick()),
    loop('outbox', 1000, () => pump.tick()),
    loop('feed', Math.max(5, cfg.feedIntervalSec) * 1000, () => feed.tick()),
  ];

  let closing = false;
  const shutdown = async (): Promise<void> => {
    if (closing) return;
    closing = true;
    log('shutting down');
    stops.forEach((s) => s());
    await Promise.allSettled([api.close(), telegram?.stop()]);
    store.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((e) => {
  console.error(`fatal: ${(e as Error).message}`);
  process.exit(1);
});
