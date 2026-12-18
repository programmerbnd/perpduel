import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import type { AbstractViemJsonRpcAccount } from '@nktkas/hyperliquid/signing';
import { useAccount, useWalletClient } from 'wagmi';
import { api, MOCK_API } from '../api/client';
import { useAppConfig, useTradeStatus } from '../api/hooks';
import type { TradeSetup } from '../api/types';
import { ErrorNote, Loading, Sec } from '../components/Bits';
import { Gate } from '../components/Wallet';
import { DEV_WALLET_ID } from '../lib/devWalletId';
import { friendlyError } from '../lib/errors';
import { shortAddr } from '../lib/format';

type StepId = 'agent' | 'approveAgent' | 'approveBuilder' | 'confirm';
type StepState = 'todo' | 'active' | 'sent' | 'done' | 'error';

interface Run {
  busy: boolean;
  /** The step being worked on, or the one that failed. */
  at: StepId | null;
  note: string | null;
  error: string | null;
}

const IDLE: Run = { busy: false, at: null, note: null, error: null };

/** Fee rate as plain words: tenths of a basis point to "5 bps (0.05%)". */
function feeWords(s: TradeSetup): string {
  const bps = s.builderFeeTenthsBps / 10;
  return `${Number.isInteger(bps) ? bps : bps.toFixed(1)} bps (${s.maxFeeRate})`;
}

function Step({ n, title, state, children }: { n: number; title: string; state: StepState; children: React.ReactNode }) {
  const label = state === 'done' ? 'Done' : state === 'active' ? 'In progress' : state === 'sent' ? 'Submitted' : state === 'error' ? 'Failed' : 'To do';
  return (
    <li className={`tstep tstep-${state}`}>
      <span className="steps-n">{n}</span>
      <div>
        <h3>
          {title} <span className={`tag ${state === 'done' ? 'tag-solid' : state === 'active' ? 'tag-live' : 'tag-line'}`}>{label}</span>
        </h3>
        {children}
      </div>
    </li>
  );
}

function Flow({ address }: { address: `0x${string}` }) {
  const qc = useQueryClient();
  const { chainId, connector } = useAccount();
  const wallet = useWalletClient();
  const status = useTradeStatus(address);
  const [run, setRun] = useState<Run>(IDLE);
  const [local, setLocal] = useState<TradeSetup | null>(null);
  // Approvals this page has submitted to Hyperliquid that the server has not confirmed yet.
  const [sent, setSent] = useState({ agent: false, builder: false });

  if (status.isLoading) return <Loading what="Reading your trading setup" />;
  if (status.isError) return <ErrorNote error={status.error} />;
  const linked = status.data?.linked === true;
  const setup = local ?? status.data?.setup ?? null;
  const isDev = connector?.id === DEV_WALLET_ID;

  if (!linked) {
    return (
      <div className="stack-s">
        <p className="msg">
          <b>{shortAddr(address)} is not linked to a Telegram account.</b> Trading from the chat acts on the wallet you
          linked, so link this one first: send /link to the bot in a direct message and open the link it gives you.
        </p>
      </div>
    );
  }

  const needBuilder = !!setup?.builderAddress;
  const ready = !!setup && setup.agentApproved && (setup.builderApproved || !needBuilder);

  /** Signs one Hyperliquid action with the connected wallet and submits it to Hyperliquid. */
  const hyperliquid = async (s: TradeSetup, action: 'agent' | 'builder', maxFeeRate?: string) => {
    if (MOCK_API) {
      // Fixture mode: nothing is signed and nothing leaves the browser.
      await new Promise((r) => setTimeout(r, 500));
      return;
    }
    if (isDev) throw new Error('The dev wallet uses published test keys and has no Hyperliquid account. Use a real wallet for trading setup.');
    const wc = wallet.data;
    if (!wc || !chainId) throw new Error('Wallet is not ready. Reconnect and try again.');
    const { ExchangeClient, HttpTransport } = await import('@nktkas/hyperliquid');
    const signer: AbstractViemJsonRpcAccount = {
      // One declared parameter: the SDK recognises a viem JSON-RPC wallet by this shape.
      signTypedData: (p) => wc.signTypedData({ ...p, account: address } as Parameters<typeof wc.signTypedData>[0]),
      getAddresses: async () => [address],
      // Hyperliquid accepts any signing chain id for these actions. Wallets insist it matches the active chain.
      getChainId: async () => chainId,
    };
    const ex = new ExchangeClient({
      transport: new HttpTransport({ isTestnet: s.hyperliquidChain === 'Testnet' }),
      wallet: signer,
    });
    if (action === 'agent') await ex.approveAgent({ agentAddress: s.agentAddress as `0x${string}`, agentName: s.agentName });
    else await ex.approveBuilderFee({ builder: s.builderAddress as `0x${string}`, maxFeeRate: maxFeeRate ?? s.maxFeeRate });
  };

  const go = async () => {
    let at: StepId = 'agent';
    const step = (id: StepId, note: string) => {
      at = id;
      setRun({ busy: true, at: id, note, error: null });
    };
    try {
      let s = setup;
      if (!s) {
        step('agent', 'Creating your agent key on the server');
        s = (await api.tradeAgent(address)).setup;
        setLocal(s);
      }
      const settled = (x: TradeSetup) => x.agentApproved && (x.builderApproved || !x.builderAddress);
      if ((sent.agent || sent.builder) && !settled(s)) {
        // Already signed on an earlier run: ask the server again before asking the wallet again.
        step('confirm', 'Asking the server to read both approvals back from Hyperliquid');
        s = (await api.tradeConfirm(address)).setup;
        setLocal(s);
        setSent({ agent: false, builder: false });
      }
      if (!s.agentApproved) {
        step('approveAgent', 'Sign the agent approval in your wallet');
        await hyperliquid(s, 'agent');
        setSent((v) => ({ ...v, agent: true }));
      }
      if (s.builderAddress && !s.builderApproved) {
        step('approveBuilder', 'Sign the builder fee approval in your wallet');
        await hyperliquid(s, 'builder');
        setSent((v) => ({ ...v, builder: true }));
      }
      step('confirm', 'Asking the server to read both approvals back from Hyperliquid');
      s = (await api.tradeConfirm(address)).setup;
      setLocal(s);
      const ok = s.agentApproved && (s.builderApproved || !s.builderAddress);
      setRun({
        busy: false, at: ok ? null : 'confirm', note: null,
        error: ok ? null : 'Hyperliquid does not show both approvals yet. Wait a few seconds and run it again.',
      });
    } catch (e) {
      setRun({ busy: false, at, note: null, error: friendlyError(e) });
    }
    void qc.invalidateQueries({ queryKey: ['tradeStatus'] });
  };

  const revokeBuilder = async () => {
    if (!setup?.builderAddress) return;
    try {
      setRun({ busy: true, at: 'approveBuilder', note: 'Sign the 0% builder fee approval in your wallet', error: null });
      await hyperliquid(setup, 'builder', '0%');
      setLocal((await api.tradeConfirm(address)).setup);
      setRun(IDLE);
    } catch (e) {
      setRun({ busy: false, at: 'approveBuilder', note: null, error: friendlyError(e) });
    }
    void qc.invalidateQueries({ queryKey: ['tradeStatus'] });
  };

  const stateOf = (id: StepId, done: boolean, submitted = false): StepState => {
    if (done) return 'done';
    if (run.at === id) return run.busy ? 'active' : run.error ? 'error' : submitted ? 'sent' : 'todo';
    return submitted ? 'sent' : 'todo';
  };

  return (
    <div className="stack">
      {MOCK_API ? <p className="msg">Mock mode: nothing is signed and nothing is sent to Hyperliquid. The steps only change fixture state.</p> : null}
      {isDev && !MOCK_API ? (
        <p className="msg msg-err">The dev wallet cannot do this. Its keys are public and it has no Hyperliquid account.</p>
      ) : null}
      <ol className="steps">
        <Step n={1} title="Agent key" state={stateOf('agent', !!setup)}>
          <p>
            The server generates an API agent key for {shortAddr(address)} and stores it encrypted.
            {setup ? (
              <>
                {' '}
                Agent address <span className="mono" title={setup.agentAddress}>{shortAddr(setup.agentAddress)}</span>, named "{setup.agentName}".
              </>
            ) : null}
          </p>
        </Step>
        <Step n={2} title="Approve the agent" state={stateOf('approveAgent', !!setup?.agentApproved, sent.agent)}>
          <p>
            You sign Hyperliquid's approveAgent{setup ? ` for ${setup.hyperliquidChain}` : ''}. The agent can place and
            cancel orders on your account. It cannot withdraw or transfer: Hyperliquid does not let agents move funds out.
          </p>
        </Step>
        {needBuilder || !setup ? (
          <Step n={3} title="Approve the builder fee" state={stateOf('approveBuilder', !!setup?.builderApproved && needBuilder, sent.builder)}>
            <p>
              {setup ? (
                <>
                  You sign approveBuilderFee for builder <span className="mono" title={setup.builderAddress ?? ''}>{shortAddr(setup.builderAddress ?? '')}</span> with
                  a maximum of {setup.maxFeeRate}. Orders placed through the bot carry a builder fee of {feeWords(setup)} of
                  the order's notional, on top of Hyperliquid's own fees.
                </>
              ) : (
                'If this server charges a builder fee, you sign an approval capping it. The exact rate shows here once the agent exists.'
              )}
            </p>
          </Step>
        ) : null}
        <Step n={needBuilder || !setup ? 4 : 3} title="Server confirms" state={stateOf('confirm', ready)}>
          <p>The server reads both approvals back from Hyperliquid. Nothing counts as set up until it sees them there.</p>
        </Step>
      </ol>

      {ready ? (
        <div className="result result-win">
          <span className="result-k">Ready</span>
          <span className="result-v">Trade from the chat</span>
          <span className="result-s">/long and /short take a coin, a leverage and a margin amount. /close takes a coin and an optional percent.</span>
        </div>
      ) : (
        <button type="button" className="btn btn-accent btn-lg btn-block" disabled={run.busy || (isDev && !MOCK_API)} onClick={() => void go()}>
          {run.error ? 'Continue setup' : setup ? 'Continue setup' : 'Set up trading'}
        </button>
      )}
      {run.busy && run.note ? (
        <p className="msg msg-busy" role="status">
          {run.note}
        </p>
      ) : null}
      {run.error ? (
        <p className="msg msg-err" role="alert">
          {run.error}
        </p>
      ) : null}

      {setup ? (
        <div className="stack-s">
          <h3 className="roster-h">How to revoke</h3>
          <ul className="plain">
            <li>
              Agent: on Hyperliquid, open the API page (app.hyperliquid.xyz/API), find the API wallet named "{setup.agentName}" and
              remove it. Orders from the bot stop working at once.
            </li>
            {needBuilder ? <li>Builder fee: approve it again at 0%. The button below signs exactly that.</li> : null}
          </ul>
          {needBuilder && setup.builderApproved ? (
            <button type="button" className="btn btn-ghost" disabled={run.busy || (isDev && !MOCK_API)} onClick={() => void revokeBuilder()}>
              Set my builder fee approval to 0%
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function Connected() {
  const { address } = useAccount();
  if (!address) return null;
  return <Flow key={address} address={address} />;
}

export function TradeSetupPage() {
  const cfg = useAppConfig();
  if (!cfg.tradingEnabled) {
    return (
      <div className="page-head">
        <h1>Trading is off</h1>
        <p>In-bot trading is not enabled on this deployment.</p>
        <Link className="btn btn-accent" to="/">
          Back to the lobby
        </Link>
      </div>
    );
  }
  return (
    <>
      <div className="page-head">
        <p className="kicker">Optional</p>
        <h1>Trade from the chat</h1>
        <p>
          Place Hyperliquid orders from Telegram with /long, /short and /close. Two signatures here, with the wallet you
          linked, and no transaction on Elysium.
        </p>
      </div>
      <Sec title="Setup">
        <Gate chain={false}>
          <Connected />
        </Gate>
      </Sec>
      <Sec title="What you are trusting">
        <ul className="plain">
          <li>The server holds the agent key, so it can place and cancel orders on your account. That is real trading power.</li>
          <li>Your funds stay on your Hyperliquid account. An agent key cannot withdraw or transfer them.</li>
          <li>The builder fee is the bot's revenue. It is one of the three inflows to the prize vault.</li>
          <li>Both approvals are signatures you make here with your own wallet, never in the chat.</li>
        </ul>
        <p className="fine">
          Match scoring does not depend on this. You can play every format while trading on Hyperliquid any way you like.
        </p>
      </Sec>
    </>
  );
}
