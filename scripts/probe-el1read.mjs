// Read-only probe of the HyperCore read precompile (EL1Read) on Elysium.
// Sends eth_call only. No key, no transaction, no state change.
//
//   node scripts/probe-el1read.mjs              testnet (99801)
//   node scripts/probe-el1read.mjs --mainnet    mainnet (99901)
//   RPC_URL=https://... node scripts/probe-el1read.mjs
//
// The official EL1Read address list and ABI were not published when this was written
// (the docs link to an "EL1Read quickstart" that does not resolve yet). The addresses
// below are the HyperEVM L1Read ones, which is where Elysium testnet answers. Treat the
// labels as HyperEVM's meaning for each address, not as a confirmed Elysium interface.

const mainnet = process.argv.includes('--mainnet');
const RPC = process.env.RPC_URL ?? (mainnet ? 'https://rpc.elysium.kinetiq.xyz' : 'https://testnet-rpc.elysium.kinetiq.xyz');
const EXPECT_CHAIN = mainnet ? 99901 : 99801;

const word = (n) => BigInt(n).toString(16).padStart(64, '0');
const ZERO_ADDR = word(0);

// label, address suffix, calldata that HyperEVM's L1Read would accept
const READS = [
  ['position (user, perp)', '0800', ZERO_ADDR + word(0)],
  ['spot balance (user, token)', '0801', ZERO_ADDR + word(0)],
  ['vault equity (user, vault)', '0802', ZERO_ADDR + ZERO_ADDR],
  ['withdrawable (user)', '0803', ZERO_ADDR],
  ['delegations (user)', '0804', ZERO_ADDR],
  ['delegator summary (user)', '0805', ZERO_ADDR],
  ['mark price (perp)', '0806', word(0)],
  ['oracle price (perp)', '0807', word(0)],
  ['spot price (pair)', '0808', word(0)],
  ['HyperCore block number', '0809', ''],
  ['perp asset info (perp)', '080a', word(0)],
  ['spot info (pair)', '080b', word(0)],
  ['token info (token)', '080c', word(0)],
  ['token supply (token)', '080d', word(0)],
  ['best bid and offer (asset)', '080e', word(0)],
  ['account margin summary (dex, user)', '080f', word(0) + ZERO_ADDR],
  ['core user exists (user)', '0810', ZERO_ADDR],
];

let id = 0;
async function rpc(method, params) {
  const res = await fetch(RPC, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const ethCall = (to, data) => rpc('eth_call', [{ to, data: '0x' + data }, 'latest']);
const addr = (suffix) => '0x' + suffix.padStart(40, '0');

function describe(r) {
  if (r.error) return { state: 'reverted', detail: r.error.message };
  if (r.result === '0x') return { state: 'no precompile', detail: 'empty return, nothing at this address' };
  return { state: 'answered', detail: r.result };
}

const chain = await rpc('eth_chainId', []);
const chainId = Number(BigInt(chain.result));
console.log(`RPC        ${RPC}`);
console.log(`chain id   ${chainId}${chainId === EXPECT_CHAIN ? '' : `  (expected ${EXPECT_CHAIN})`}`);

// ArbSys.arbOSVersion() reports 55 + the ArbOS version.
const arbos = await ethCall(addr('64'), '051038f2');
if (arbos.result && arbos.result !== '0x') console.log(`ArbOS      ${Number(BigInt(arbos.result)) - 55}`);

const counts = { answered: 0, reverted: 0, 'no precompile': 0 };
console.log('');
for (const [label, suffix, data] of READS) {
  const d = describe(await ethCall(addr(suffix), data));
  counts[d.state]++;
  console.log(`0x${suffix}  ${d.state.padEnd(13)}  ${label.padEnd(36)}  ${d.detail}`);
}

// A height that moves between two reads shows the HyperCore feed is live, not a constant.
const h1 = await ethCall(addr('0809'), '');
await new Promise((r) => setTimeout(r, 2000));
const h2 = await ethCall(addr('0809'), '');
if (h1.result && h1.result !== '0x' && h2.result && h2.result !== '0x') {
  const a = BigInt(h1.result);
  const b = BigInt(h2.result);
  console.log(`\nheight     ${a} -> ${b} over 2 s (${b - a} blocks, ${b > a ? 'advancing' : 'NOT advancing'})`);
}

console.log(`\nsummary    ${counts.answered} answered, ${counts.reverted} reverted, ${counts['no precompile']} with no precompile`);
if (counts.answered <= 1 && counts.reverted > 0) {
  console.log('           The precompile range is installed but data reads are not being served yet.');
} else if (counts.answered === 0) {
  console.log('           No read precompile at these addresses on this network.');
} else {
  console.log('           Data reads are answering. Decode against the published ABI before trusting any value.');
}
