// Sets deployBlock in deployments/<chainId>.json to the block of the first deploy transaction,
// read from the forge broadcast receipts. On Arbitrum Orbit chains the block number a script
// sees can differ from the chain's own block height, and the indexer needs the real one.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const chainId = process.argv[2];
if (!/^\d+$/.test(chainId ?? '')) {
  console.error('usage: node scripts/fix-deploy-block.mjs <chainId>');
  process.exit(1);
}
const run = JSON.parse(readFileSync(resolve(root, `contracts/broadcast/Deploy.s.sol/${chainId}/run-latest.json`), 'utf8'));
const blocks = (run.receipts ?? []).map((r) => Number(BigInt(r.blockNumber))).filter((n) => Number.isFinite(n));
if (blocks.length === 0) {
  console.error('No receipts in the broadcast file. Did the deploy go through?');
  process.exit(1);
}
const file = resolve(root, `deployments/${chainId}.json`);
const dep = JSON.parse(readFileSync(file, 'utf8'));
dep.deployBlock = Math.min(...blocks);
writeFileSync(file, JSON.stringify(dep, null, 2) + '\n');
console.log(`deployments/${chainId}.json deployBlock = ${dep.deployBlock}`);
