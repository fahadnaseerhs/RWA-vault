import {
  Button,
  Check,
  DataList,
  DataRow,
  Field,
  HexValue,
  Notice,
  PreviewDialog,
  StepList,
  explorerUrl,
  useKeepFocus,
} from "@rwa-vault/ui";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { BaseError, InsufficientFundsError, type Address, type EIP1193Provider } from "viem";
import {
  RecordGone,
  deployer,
  readChain,
  type Deployer,
  type StartCheck,
} from "../deploy/chain.js";
import {
  NO_HELPER,
  deploymentFile,
  helperClient,
  type DeployHelper,
} from "../deploy/helper-client.js";
import { ownerCalls } from "../deploy/owner-calls.js";
import {
  CONTRACT_STEPS,
  DEFAULT_NAMES,
  PUBLIC_TEST,
  ROLE_KEYS,
  ROLE_NAMES,
  TX_STEPS,
  all,
  formProblems,
  isCreate,
  makePlan,
  roleOf,
  roles,
  type CreateStep,
  type Plan,
  type PlanForm,
  type TxStep,
} from "../deploy/plan.js";
import {
  addressesOf,
  browserStore,
  nextStep,
  type Progress,
  type Store,
} from "../deploy/progress.js";
import { THRESHOLD } from "../deploy/safe.js";
import { verifyWiring, type WiringCheck } from "../deploy/wiring.js";
import { deploymentFor } from "../onboarding/deployments.js";
import { ChainRevert, ConnectionLost, SignerRefused, failureSentence } from "../onboarding/send.js";
import { Problem, PublicNote, Sent } from "./common.js";

const STEP_NAMES = [
  "Check",
  "Owner wallet",
  "Nine contracts",
  "KYC issuer",
  "Two owners sign",
  "Send the setup",
  "Open the token",
  "Final check",
] as const;

const NAMES: Record<CreateStep, string> = {
  safe: "Owner wallet",
  claimTopicsRegistry: "Claim topics",
  trustedIssuersRegistry: "Trusted issuers",
  identityRegistryStorage: "Investor storage",
  identityRegistry: "Investor list",
  assetRegistry: "Lot registry",
  attestationSource: "Slip record",
  compliance: "Token rules",
  assetLiveModule: "LIVE rule",
  token: "Token",
  kycIssuer: "KYC issuer",
};

const PUBLIC_NAME = "Arbitrum Sepolia";

function stepNumber(p: Progress | undefined): number {
  if (!p) return 0;
  const next = nextStep(p);
  if (!next) return 7;
  if (next === "safe") return 1;
  if (next === "kycIssuer") return 3;
  if (next === "ownerBatch") return p.signatures.length < THRESHOLD ? 4 : 5;
  return next === "unpause" ? 6 : 2;
}

/** What to tell the person. A wallet that went silent may still have sent something. */
function sentence(e: unknown): string {
  if (e instanceof SignerRefused || e instanceof ChainRevert) return failureSentence(e, 0n);
  if (e instanceof BaseError && e.walk((x) => x instanceof InsufficientFundsError)) {
    return "This wallet does not have enough test ETH. Nothing was sent.";
  }
  // A wallet's own error has a number. Its text can hold the RPC address, and any key in it.
  const fromWallet = typeof (e as { code?: unknown } | undefined)?.code === "number";
  if (e instanceof BaseError || e instanceof ConnectionLost || fromWallet) {
    return "The wallet or the network did not answer. Press the button again: this page first looks up what happened, so nothing is sent twice.";
  }
  return e instanceof Error ? e.message : "The wallet did not answer. Load this page again.";
}

/** One tab at a time: two could ask the wallet for the same step. */
async function alone(chainId: number, work: () => Promise<void>) {
  if (!navigator.locks) return work();
  await navigator.locks.request(`qora-deploy-${chainId}`, { ifAvailable: true }, async (lock) => {
    if (!lock) throw new SignerRefused("This page is busy in another tab. Use only one.");
    await work();
  });
}

interface Session {
  readonly chainId: number;
  readonly d: Deployer;
  readonly store: Store;
}

/**
 * Screen S7, Deploy (T5.4): thirteen transactions and two signatures, one step at a time. The
 * browser wallet signs everything; no key is ever typed here. A closed page continues.
 */
export function DeployPage({
  provider = window.ethereum,
  helper = localHelper,
  verify = verifyWiring,
  onChain,
}: {
  provider?: EIP1193Provider | undefined;
  helper?: DeployHelper;
  verify?: typeof verifyWiring;
  /** Tells the page's frame which network label to show. */
  onChain: (chainId: number | undefined) => void;
}) {
  const [session, setSession] = useState<Session>();
  const [progress, setProgress] = useState<Progress>();
  const [account, setAccount] = useState<Address>();
  const [last, setLast] = useState<Plan>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [gone, setGone] = useState(false);
  const [unanswered, setUnanswered] = useState(false);

  const leave = useCallback(
    (why: string) => {
      setSession(undefined);
      setError(why);
      onChain(undefined);
    },
    [onChain],
  );

  useEffect(() => {
    if (!provider || !session) return;
    const readAccount = () =>
      void session.d.seat().then(
        (s) => setAccount(s.account),
        () => setAccount(undefined),
      );
    const moved = () => leave("The wallet moved to another network. Connect again to go on.");
    provider.on("accountsChanged", readAccount);
    provider.on("chainChanged", moved);
    return () => {
      provider.removeListener("accountsChanged", readAccount);
      provider.removeListener("chainChanged", moved);
    };
  }, [provider, session, leave]);

  async function act(work: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    setUnanswered(false);
    try {
      await work();
    } catch (e) {
      setError(sentence(e));
      if (e instanceof RecordGone) setGone(true);
    } finally {
      setBusy(false);
    }
  }

  const connect = () =>
    act(async () => {
      if (!provider) return;
      const chainId = await readChain(provider);
      const kept = browserStore(chainId);
      // Everything written down shows at once, a transaction number included.
      const store: Store = {
        ...kept,
        save(next) {
          kept.save(next);
          setProgress(next);
        },
      };
      const d = deployer(provider, chainId, store, helper);
      let { account: front } = await d.seat();
      if (!front) {
        await d.shareAccounts();
        ({ account: front } = await d.seat());
      }
      setAccount(front);
      setGone(false);
      onChain(chainId);
      setSession({ chainId, d, store });
      setLast(store.load()?.plan);
      setProgress(store.load());
      await alone(chainId, async () => setUnanswered(await d.resume()));
    });

  const ref = useKeepFocus<HTMLDivElement>(session && stepNumber(progress), busy);

  if (!session) {
    return (
      <section className="step connect">
        <h2>Connect your wallet</h2>
        <p>
          This page creates the contracts of one lot, step by step. It works on the practice copy
          and on Arbitrum Sepolia only. Your wallet signs everything; no key is typed here.
        </p>
        <Button kind="main" disabled={!provider || busy} onClick={() => void connect()}>
          Browser wallet
        </Button>
        {!provider && <p>No wallet was found in this browser.</p>}
        {error && <Problem>{error}</Problem>}
      </section>
    );
  }

  const { chainId, d, store } = session;
  const p = progress;

  function startAgain() {
    setLast(p?.plan);
    store.clear();
    setProgress(undefined);
    setGone(false);
    setError(undefined);
  }

  /** Runs steps in order, showing each result as it comes. */
  const send = (steps: readonly TxStep[]) =>
    act(() =>
      alone(chainId, async () => {
        setProgress(store.load()); // another tab may have gone on
        for (const s of steps) await d.send(s);
      }),
    );

  const sign = () => act(() => alone(chainId, () => d.signBatch()));

  return (
    <div className="console-body">
      <div className="step">
        <StepList steps={STEP_NAMES} current={stepNumber(p)} />
        <p>
          {account ? (
            <>
              Wallet: {(p && roleOf(p.plan, account)) ?? "account"}{" "}
              <HexValue value={account} what="your address" />
            </>
          ) : (
            "The wallet shares no account."
          )}
        </p>
        <Button kind="text" disabled={busy} onClick={() => void act(() => d.shareAccounts())}>
          Choose accounts in the wallet
        </Button>
      </div>
      <div className="step" ref={ref}>
        {current()}
        {busy && (
          <p role="status">
            {p?.asked?.hash
              ? "Working. This was sent and waits for the network."
              : "Working. If your wallet is open, it is waiting for your answer."}
          </p>
        )}
        {unanswered && (
          <Notice kind="warning">
            The last request was never answered. If your wallet still shows it, reject it there
            before you go on.
          </Notice>
        )}
        {p?.asked?.hash && <Sent chainId={chainId} hash={p.asked.hash} waiting />}
        {error && <Problem>{error}</Problem>}
        {gone && (
          <Button kind="main" onClick={startAgain}>
            Start a new deployment
          </Button>
        )}
        {p && <Created p={p} />}
        {p && !gone && nextStep(p) && <Abandon p={p} busy={busy} onYes={startAgain} />}
      </div>
    </div>
  );

  function current(): ReactNode {
    if (!p) {
      return (
        <CheckStep
          chainId={chainId}
          d={d}
          helper={helper}
          last={last}
          onPlan={(plan) => {
            store.save({ plan, done: {}, signatures: [] });
          }}
        />
      );
    }
    if (gone) return null;
    const step = { p, account, busy };
    const left = CONTRACT_STEPS.filter((s) => !p.done[s]);
    switch (stepNumber(p)) {
      case 1:
        return (
          <SendStep
            {...step}
            key="safe"
            title="Create the owner wallet"
            confirm="Create it now"
            typeName={chainId === PUBLIC_TEST}
            onSend={() => void send(["safe"])}
          >
            <p>
              Three owners, and any two of them must agree. This wallet will own every contract.
            </p>
          </SendStep>
        );
      case 2:
        return (
          <SendStep
            {...step}
            key="contracts"
            title="Create the nine contracts"
            button={left.length < 9 ? `Create the other ${left.length}` : undefined}
            confirm="Create them now"
            onSend={() => void send(left)}
          >
            <p>
              Your wallet asks once for each contract, {left.length} in all. You can stop between
              two of them and go on later.
            </p>
          </SendStep>
        );
      case 3:
        return (
          <SendStep
            {...step}
            key="kyc"
            title="Create the KYC issuer"
            confirm="Create it now"
            onSend={() => void send(["kycIssuer"])}
          >
            <p>The KYC officer&apos;s wallet is its only key. The Agent just pays for it.</p>
          </SendStep>
        );
      case 4:
        return <SignStep {...step} onSign={() => void sign()} />;
      case 5:
        return (
          <SendStep
            {...step}
            key="batch"
            title="Send the signed setup"
            button="Send the setup"
            confirm="Send it now"
            onSend={() => void send(["ownerBatch"])}
          >
            <p>Two owners signed. The ten calls go together: all of them happen, or none.</p>
          </SendStep>
        );
      case 6:
        return (
          <SendStep
            {...step}
            key="open"
            title="Open the token"
            confirm="Open it now"
            onSend={() => void send(["unpause"])}
          >
            <p>
              The token starts closed. Once open, it can be created for a LIVE lot and sent between
              approved investors.
            </p>
          </SendStep>
        );
      default:
        return (
          <FinalStep
            p={p}
            d={d}
            verify={verify}
            onSave={async (file) => {
              const saved = await helper.save(file);
              store.save({ ...p, saved });
            }}
            onAgain={startAgain}
          />
        );
    }
  }
}

const localHelper = helperClient();

/** Step 0: seven different wallets, the names, and what the network must have. */
function CheckStep({
  chainId,
  d,
  helper,
  last,
  onPlan,
}: {
  chainId: number;
  d: Deployer;
  helper: DeployHelper;
  last: Plan | undefined;
  onPlan: (plan: Plan) => void;
}) {
  const [form, setForm] = useState<PlanForm>(() => {
    if (last) {
      const { lot, tokenName, tokenSymbol } = last;
      return { ...roles(last), lot, tokenName, tokenSymbol };
    }
    const empty = Object.fromEntries(ROLE_KEYS.map((k) => [k, ""]));
    return { ...(empty as Record<(typeof ROLE_KEYS)[number], string>), ...DEFAULT_NAMES };
  });
  const [problems, setProblems] = useState<string[]>([]);
  const [checks, setChecks] = useState<StartCheck[]>();
  const [busy, setBusy] = useState(false);
  const field = (key: keyof PlanForm, label: string, hint?: string) => (
    <Field
      key={key}
      label={label}
      {...(hint && { hint })}
      value={form[key]}
      disabled={busy}
      spellCheck={false}
      autoComplete="off"
      onChange={(e) => {
        setForm({ ...form, [key]: e.target.value });
        setChecks(undefined);
        setProblems([]);
      }}
    />
  );

  async function check() {
    setBusy(true);
    setChecks(undefined);
    try {
      const wrong = formProblems(form);
      const [status, publicProblem] = await Promise.all([
        helper.status(),
        chainId === PUBLIC_TEST ? helper.publicProblem() : undefined,
      ]);
      if (chainId === PUBLIC_TEST && status?.lots[chainId]?.includes(form.lot.trim())) {
        wrong.push("This lot name was already used on this network. Choose another.");
      }
      setProblems(wrong);
      if (wrong.length) return;
      const plan = makePlan(form, chainId, 0n);
      setChecks([
        ...(await d.startChecks(plan.agent, plan.submitter)),
        chainId === PUBLIC_TEST
          ? {
              ok: !publicProblem,
              required: true,
              text: publicProblem ?? "The contract code is committed, and this page holds the same",
            }
          : {
              ok: !!status,
              required: false,
              text: status ? "The addresses can be saved to the project folder" : NO_HELPER,
            },
      ]);
    } catch (e) {
      setProblems([sentence(e)]);
    } finally {
      setBusy(false);
    }
  }

  const ready = checks?.every((c) => c.ok || !c.required);
  return (
    <>
      <h2>Check the wallets and the network</h2>
      <p>Paste the public address of each role. Each role needs its own wallet.</p>
      {ROLE_KEYS.map((k) => field(k, ROLE_NAMES[k], k === "agent" ? "Pays for everything." : ""))}
      <div className="step-part">
        <h3>Names</h3>
        {field(
          "lot",
          "Lot",
          chainId === PUBLIC_TEST
            ? "A lot name can be used once on this network. Deploying again needs a new one."
            : "",
        )}
        {field("tokenName", "Token name")}
        {field("tokenSymbol", "Token symbol")}
      </div>
      {!ready && (
        <Button kind="main" disabled={busy} onClick={() => void check()}>
          Check wallets and network
        </Button>
      )}
      {problems.map((t) => (
        <Problem key={t}>{t}</Problem>
      ))}
      {checks && (
        <ul className="checks" aria-label="Checks">
          {checks.map((c) => (
            <Check key={c.text} ok={c.ok}>
              {c.text}
              {!c.ok && !c.required && " (you can go on without it)"}
            </Check>
          ))}
        </ul>
      )}
      {ready && (
        <Button
          kind="main"
          onClick={() => {
            const salt = crypto.getRandomValues(new BigUint64Array(1))[0]!;
            onPlan(makePlan(form, chainId, salt));
          }}
        >
          Start with this plan
        </Button>
      )}
    </>
  );
}

/** A step the Agent sends: what it does, a preview, then the wallet. */
function SendStep({
  p,
  account,
  busy,
  title,
  button = title,
  confirm,
  typeName = false,
  onSend,
  children,
}: {
  p: Progress;
  account: Address | undefined;
  busy: boolean;
  title: string;
  button?: string | undefined;
  confirm: string;
  /** On the public network the first step waits for the network's name (rule 3). */
  typeName?: boolean;
  onSend: () => void;
  children: ReactNode;
}) {
  const [preview, setPreview] = useState(false);
  const [name, setName] = useState("");
  const { plan } = p;
  const isAgent = account?.toLowerCase() === plan.agent.toLowerCase();
  const named = !typeName || name.trim().toLowerCase() === PUBLIC_NAME.toLowerCase();
  return (
    <>
      <h2>{title}</h2>
      {children}
      {!isAgent && <Choose who="Agent" address={plan.agent} />}
      {typeName && (
        <Field
          label={`Type the network's name: ${PUBLIC_NAME}`}
          value={name}
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
        />
      )}
      <Button kind="main" disabled={!isAgent || !named || busy} onClick={() => setPreview(true)}>
        {button}
      </Button>
      {preview && (
        <PreviewDialog
          title={`${button}?`}
          confirm={confirm}
          onCancel={() => setPreview(false)}
          onConfirm={() => {
            setPreview(false);
            onSend();
          }}
        >
          {children}
          <DataList label="What will be sent">
            <DataRow name="Paid by">Agent</DataRow>
            <DataRow name="Lot">{plan.lot}</DataRow>
            <DataRow name="Token">
              {plan.tokenName} ({plan.tokenSymbol})
            </DataRow>
          </DataList>
          <PublicNote chainId={plan.chainId} />
        </PreviewDialog>
      )}
    </>
  );
}

function Choose({ who, address }: { who: string; address: Address }) {
  return (
    <Notice>
      Choose the {who} in the wallet: <HexValue value={address} what={`the ${who}'s address`} />
    </Notice>
  );
}

/** Step 4: the ten calls in words, and two free signatures. */
function SignStep({
  p,
  account,
  busy,
  onSign,
}: {
  p: Progress;
  account: Address | undefined;
  busy: boolean;
  onSign: () => void;
}) {
  const [preview, setPreview] = useState(false);
  const { plan, signatures } = p;
  const a = all(addressesOf(p));
  const calls = ownerCalls(plan, a);
  const nameOf = (to: Address) =>
    NAMES[(Object.keys(NAMES) as CreateStep[]).find((k) => a[k] === to) ?? "safe"];
  const same = (x: Address, y: Address | undefined) => x.toLowerCase() === y?.toLowerCase();
  const signed = (o: Address) => signatures.some((s) => same(s.owner, o));
  const owner = plan.owners.find((o) => same(o, account));
  const who = owner && ROLE_NAMES[`owner${(plan.owners.indexOf(owner) + 1) as 1 | 2 | 3}`];
  return (
    <>
      <h2>Two owners sign the setup</h2>
      <p>
        These ten calls connect the contracts and give each role its rights. Signing is free and
        sends nothing.
      </p>
      <ol className="calls" aria-label="Setup calls">
        {calls.map((c) => (
          <li key={c.text}>
            {c.text}
            <span className="q-hint"> {nameOf(c.to)}</span>
          </li>
        ))}
      </ol>
      <DataList label="Signatures">
        {plan.owners.map((o, i) => (
          <DataRow key={o} name={`Owner ${i + 1}`} note={signed(o) ? "Signed" : "Not signed"}>
            <HexValue value={o} what={`Owner ${i + 1}'s address`} />
          </DataRow>
        ))}
      </DataList>
      <p role="status">
        {signatures.length} of {THRESHOLD} signatures.
      </p>
      {(!owner || signed(owner)) && (
        <Notice>
          {owner ? `${who} has signed. Choose another owner` : "Choose one of the three owners"} in
          the wallet.
        </Notice>
      )}
      <Button
        kind="main"
        disabled={!owner || signed(owner) || busy}
        onClick={() => setPreview(true)}
      >
        {who && owner && !signed(owner) ? `Sign as ${who}` : "Sign as an owner"}
      </Button>
      {preview && who && (
        <PreviewDialog
          title={`Sign as ${who}?`}
          confirm="Sign now"
          onCancel={() => setPreview(false)}
          onConfirm={() => {
            setPreview(false);
            onSign();
          }}
        >
          <p>
            You agree to all ten calls on the page behind this. Your wallet shows the owner wallet
            below as the contract, and one block of data that holds the ten calls.
          </p>
          <DataList label="What will be signed">
            <DataRow name="Owner wallet">
              <HexValue value={a.safe} what="the owner wallet's address" />
            </DataRow>
            <DataRow name="Calls">{calls.length}</DataRow>
          </DataList>
        </PreviewDialog>
      )}
    </>
  );
}

/** Step 7: reads everything back from the chain, then writes the addresses file. */
function FinalStep({
  p,
  d,
  verify,
  onSave,
  onAgain,
}: {
  p: Progress;
  d: Deployer;
  verify: typeof verifyWiring;
  onSave: (file: ReturnType<typeof deploymentFile>) => Promise<void>;
  onAgain: () => void;
}) {
  const [checks, setChecks] = useState<WiringCheck[]>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const { plan } = p;
  const a = all(addressesOf(p));
  // The page reloads when the file changes, maybe before it could note that it saved it.
  const saved =
    p.saved ??
    (deploymentFor(plan.chainId)?.token.toLowerCase() === a.token.toLowerCase()
      ? `contracts/deployments/${plan.chainId}.json`
      : undefined);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    try {
      await work();
    } catch (e) {
      setError(sentence(e));
    } finally {
      setBusy(false);
    }
  }
  const check = () => run(async () => setChecks(await verify(d.pub, plan, a)));
  useEffect(() => {
    void check();
  }, []); // once on arrival; the button repeats it

  const passed = checks?.every((c) => c.ok);
  const save = () =>
    run(() => {
      const block = Math.min(...CONTRACT_STEPS.map((s) => p.done[s]!.block));
      return onSave(deploymentFile(plan, a, block));
    });
  return (
    <>
      <h2>{passed ? "Everything is in place" : "Check everything on the chain"}</h2>
      {passed && !saved && (
        <>
          <p>
            All {checks!.length} checks passed. Save the addresses so that every page uses them.
          </p>
          <Button kind="main" disabled={busy} onClick={() => void save()}>
            Save the addresses
          </Button>
        </>
      )}
      {passed && saved && (
        <Notice>
          Saved to {saved}. Load any other open page again, so that it uses this deployment. Next,
          onboard the lot {plan.lot}.
        </Notice>
      )}
      {checks && !passed && (
        <Problem>A check failed. Nothing was saved. Do not use these contracts.</Problem>
      )}
      {error && <Problem>{error}</Problem>}
      {checks && (
        <ul className="checks" aria-label="Checks">
          {checks.map((c) => (
            <Check key={c.id} ok={c.ok}>
              {c.text}
            </Check>
          ))}
        </ul>
      )}
      <Button disabled={busy} onClick={() => void check()}>
        Check again
      </Button>
      {(saved || (checks && !passed)) && (
        <Button disabled={busy} onClick={onAgain}>
          Start a new deployment
        </Button>
      )}
    </>
  );
}

/** Every address so far, and the last transaction. */
function Created({ p }: { p: Progress }) {
  const { chainId } = p.plan;
  const have = TX_STEPS.filter(isCreate).filter((s) => p.done[s]);
  const last = [...TX_STEPS].reverse().find((s) => p.done[s]);
  if (!last) return null;
  return (
    <div className="step-part">
      <h3>Created so far</h3>
      <DataList label="Created so far">
        {have.map((s) => {
          const at = p.done[s]!.address!;
          return (
            <DataRow key={s} name={NAMES[s]}>
              <HexValue
                value={at}
                what={`the ${NAMES[s]} address`}
                href={explorerUrl(chainId, "address", at)}
              />
            </DataRow>
          );
        })}
      </DataList>
      <Sent chainId={chainId} hash={p.done[last]!.hash} />
    </div>
  );
}

/** A mistake in the plan can only be put right by starting again. */
function Abandon({ p, busy, onYes }: { p: Progress; busy: boolean; onYes: () => void }) {
  const [ask, setAsk] = useState(false);
  const made = Object.keys(p.done).length > 0;
  return (
    <>
      <Button kind="text" disabled={busy} onClick={() => (made ? setAsk(true) : onYes())}>
        {made ? "Stop and start again" : "Change the plan"}
      </Button>
      {ask && (
        <PreviewDialog
          title="Start again?"
          confirm="Forget this deployment"
          onCancel={() => setAsk(false)}
          onConfirm={onYes}
        >
          <p>
            This page forgets the contracts above. They stay on the chain, unused, and creating new
            ones costs test ETH again.
          </p>
        </PreviewDialog>
      )}
    </>
  );
}
