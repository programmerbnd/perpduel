import { useAccount } from 'wagmi';
import { mockUSDCAbi } from '../abi';
import { TxStatus } from './Wallet';
import { useAddrs, useTx } from '../lib/tx';

const AMOUNT = 1_000_000_000n; // 1,000 test USDC

/** Anvil and testnet only: MockUSDC has a free mint. Renders nothing when USDC is real. */
export function MintButton() {
  const a = useAddrs();
  const { address } = useAccount();
  const tx = useTx();
  if (!a.mockUsdc || a.chainId === 99901 || !address) return null;
  return (
    <div className="stack-s">
      <button
        type="button"
        className="btn btn-ghost btn-block"
        disabled={tx.state.busy}
        onClick={() =>
          void tx.run(async () => {
            await tx.send('Mint test USDC', () =>
              tx.write({ address: a.usdc, abi: mockUSDCAbi, functionName: 'mint', args: [address, AMOUNT], chainId: a.chainId }),
            );
            return 'Minted 1,000 test USDC.';
          })
        }
      >
        Mint test USDC
      </button>
      <TxStatus state={tx.state} />
    </div>
  );
}
