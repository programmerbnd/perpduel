// Runs a local chain for Quick Draw and deploys it against the stand-in price source.
//
//   cd contracts && forge build        (once, to produce the artifacts)
//   cd web && npm run quickdraw:chain  (leave running)
//   cd web && npm run dev:quickdraw    (in a second terminal)
//
// Local only. It starts anvil on 127.0.0.1:8545 (chain 31337), deploys StandInPrices and
// QuickDraw with anvil's own well-known test account, seeds a stand-in BTC price and writes
// the two addresses to web/.env.quickdraw.local, which git ignores. It never talks to any
// other network and refuses to continue if the chain id is not 31337.

import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPublicClient, createWalletClient, defineChain, http } from 'viem';
import { mnemonicToAccount } from 'viem/accounts';

const here = dirname(fileURLToPath(import.meta.url));
const RPC = 'http://127.0.0.1:8545';
const PORT = 8545;
// anvil's default mnemonic. Public test accounts that exist on every local anvil chain.
const MNEMONIC = 'test test test test test test test test test test test junk';

const SETTLE_GRACE_SEC = 120;
const MAX_STALENESS_MS = 10_000n;
const BTC = 0;
// HyperCore reports the BTC mark price in tenths of a dollar. 1_040_000 reads as 104,000.0.
const SEED_PRICE = 1_040_000n;
const SEED_CORE_BLOCK = 819_000_000n;

const chain = defineChain({
  id: 31337,
  name: 'Anvil',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
});

async function artifact(name) {
  const path = join(here, '..', '..', 'contracts', 'out', `${name}.sol`, `${name}.json`);
  try {
    const json = JSON.parse(await readFile(path, 'utf8'));
    return { abi: json.abi, bytecode: json.bytecode.object };
  } catch {
    throw new Error(`Missing ${path}. Run "forge build" in the contracts folder first.`);
  }
}

const anvilBin = process.platform === 'win32' ? join(homedir(), '.foundry', 'bin', 'anvil.exe') : 'anvil';
const anvil = spawn(anvilBin, ['--host', '127.0.0.1', '--port', String(PORT), '--chain-id', '31337', '--silent'], {
  stdio: ['ignore', 'inherit', 'inherit'],
});
anvil.on('error', (e) => {
  console.error(`Could not start anvil (${e.message}). Install Foundry or free port ${PORT}.`);
  process.exit(1);
});
anvil.on('exit', (code) => process.exit(code ?? 0));
const stop = () => anvil.kill();
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

const pub = createPublicClient({ chain, transport: http(RPC) });

async function waitForChain() {
  for (let i = 0; i < 50; i++) {
    try {
      return await pub.getChainId();
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  throw new Error('anvil did not answer on ' + RPC);
}

try {
  const chainId = await waitForChain();
  if (chainId !== 31337) throw new Error(`Refusing to deploy: chain id is ${chainId}, expected 31337.`);

  const deployer = mnemonicToAccount(MNEMONIC, { addressIndex: 9 });
  const wallet = createWalletClient({ account: deployer, chain, transport: http(RPC) });

  const deploy = async (name, args) => {
    const { abi, bytecode } = await artifact(name);
    const hash = await wallet.deployContract({ abi, bytecode, args });
    const receipt = await pub.waitForTransactionReceipt({ hash });
    return { abi, address: receipt.contractAddress };
  };

  const feed = await deploy('StandInPrices', []);
  const duel = await deploy('QuickDraw', [feed.address, SETTLE_GRACE_SEC, MAX_STALENESS_MS]);

  const seed = await wallet.writeContract({
    address: feed.address,
    abi: feed.abi,
    functionName: 'set',
    args: [BTC, SEED_PRICE, SEED_CORE_BLOCK, BigInt(Date.now())],
  });
  await pub.waitForTransactionReceipt({ hash: seed });

  const env = [
    '# Written by scripts/quickdraw-local.mjs. Local anvil addresses only.',
    `VITE_QD_ADDRESS=${duel.address}`,
    `VITE_QD_FEED=${feed.address}`,
    '',
  ].join('\n');
  await writeFile(join(here, '..', '.env.quickdraw.local'), env);

  console.log(`anvil       ${RPC} (chain 31337)`);
  console.log(`StandIn     ${feed.address}`);
  console.log(`QuickDraw   ${duel.address}`);
  console.log('Wrote web/.env.quickdraw.local. Now run: npm run dev:quickdraw');
  console.log('Leave this running. Ctrl+C stops the chain.');
} catch (e) {
  console.error(e.message);
  stop();
  process.exit(1);
}
