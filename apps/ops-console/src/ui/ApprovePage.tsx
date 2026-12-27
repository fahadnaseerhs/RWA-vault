import {
  Button,
  DataList,
  DataRow,
  Field,
  HexValue,
  Notice,
  PreviewDialog,
  StepList,
  Tick,
  explorerUrl,
  useKeepFocus,
} from "@rwa-vault/ui";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import type { Hex } from "viem";
import type { ApprovalChain, ApprovalRole } from "../approval/chain.js";
import {
  countryNumber,
  parseRequest,
  requestLink,
  type ApprovalRequest,
} from "../approval/request.js";
import { ZERO_ADDRESS } from "../onboarding/logic.js";
import { failureSentence, type OnSent } from "../onboarding/send.js";
import { Problem, PublicNote, Sent } from "./common.js";

const STEPS = ["Identity", "Approval", "Signature", "Register"] as const;
type Stage = "create" | "sign" | "add" | "register" | "listed";
const STAGES: readonly Stage[] = ["create", "sign", "add", "register", "listed"];

const ROLE_NAME: Record<ApprovalRole, string> = {
  investor: "investor",
  officer: "KYC officer",
  agent: "agent",
};

/** Whose turn it is, what the others read meanwhile, and whom the link is for. */
const TURN = {
  create: { role: "investor", wait: "The investor starts.", to: "" },
  sign: { role: "officer", wait: "The KYC officer signs next.", to: "the KYC officer" },
  add: { role: "investor", wait: "The investor adds the signature next.", to: "the investor" },
  register: { role: "agent", wait: "The agent registers the investor next.", to: "the agent" },
} as const;

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * Screen S4 (T5.3a §1): four steps by three people, each on their own computer. The step is
 * worked out from the chain and the link every time, never remembered, and "Approved" appears
 * only when `isVerified(wallet)` is true.
 */
export function ApprovePage({
  chain,
  request,
  base,
  onRequest,
}: {
  chain: ApprovalChain;
  request: ApprovalRequest | undefined;
  /** This page's address without the `#…` part. */
  base: string;
  onRequest: (r: ApprovalRequest) => void;
}) {
  const wallet = request?.wallet ?? (chain.role === "investor" ? chain.signer : undefined);
  const otherNetwork = !!request && request.chainId !== chain.chainId;
  const enabled = !!wallet && !otherNetwork;
  const status = useQuery({
    queryKey: ["approval", chain.chainId, wallet, request?.identity],
    queryFn: () => chain.status(wallet!, request?.identity),
    enabled,
    refetchInterval: 4000,
  });
  const signature = useQuery({
    queryKey: ["claim", chain.chainId, request?.identity, request?.signature],
    queryFn: () => chain.claimValid(request!.identity, request!.signature!),
    enabled: enabled && !!request?.signature,
  });
  const approval = useQuery({
    queryKey: ["consent", chain.chainId, request],
    queryFn: () => chain.approvalValid(request!),
    enabled: enabled && !!request?.approval,
  });
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<Hex>();

  async function run(step: (onSent: OnSent) => Promise<Hex | void>) {
    setBusy(true);
    setError(undefined);
    setSent(undefined);
    try {
      const hash = await step(setSent);
      if (hash) setSent(hash);
    } catch (e) {
      setError(failureSentence(e, 0n));
    } finally {
      setBusy(false);
      await status.refetch();
    }
  }

  const s = status.data;
  const stage: Stage | undefined = !wallet
    ? "create"
    : !s ||
        (request?.signature && signature.data === undefined && !s.claimHeld) ||
        (request?.approval && approval.data === undefined)
      ? undefined
      : s.listedIdentity !== ZERO_ADDRESS
        ? "listed"
        : !request
          ? "create"
          : !approval.data
            ? "sign" // whatever else is there, the officer has not approved this wallet
            : s.claimHeld
              ? "register"
              : signature.data
                ? "add"
                : "sign";

  const ref = useKeepFocus<HTMLElement>(s?.verified ? "approved" : stage, busy);

  return (
    <div className="console-body">
      <div className="step">
        <StepList steps={STEPS} current={s?.verified ? 4 : stage ? STAGES.indexOf(stage) : 0} />
        <p>
          Connected as the {ROLE_NAME[chain.role]}{" "}
          <HexValue value={chain.signer} what="your address" />
        </p>
      </div>
      <section className="step" ref={ref}>
        {body()}
        {error && <Problem>{error}</Problem>}
        <Sent chainId={chain.chainId} hash={sent} waiting={busy} />
      </section>
    </div>
  );

  function body(): ReactNode {
    if (otherNetwork) {
      return <Problem>This request was made on another network. Ask for a new link.</Problem>;
    }
    if (status.isError || signature.isError || approval.isError) {
      return <Problem>Could not read this request from the chain.</Problem>;
    }
    if (!stage) return <p>Reading the request from the chain…</p>;
    if (stage === "listed") return listed();
    return (
      <>
        {request && (
          <DataList label="Request">
            <DataRow name="Investor's wallet">
              <HexValue
                value={request.wallet}
                what="investor's wallet"
                href={explorerUrl(chain.chainId, "address", request.wallet)}
              />
            </DataRow>
            <DataRow name="On-chain identity">
              <HexValue
                value={request.identity}
                what="identity address"
                href={explorerUrl(chain.chainId, "address", request.identity)}
              />
            </DataRow>
          </DataList>
        )}
        {request?.signature && signature.data === false && !s?.claimHeld && (
          <Problem>
            This approval was not signed by the KYC officer of this deployment. It cannot be used.
          </Problem>
        )}
        {request && s && !s.ownedByWallet ? (
          <Problem>This identity does not belong to this wallet. Do not approve it.</Problem>
        ) : approval.data === false ||
          (stage === "sign" && s?.claimHeld && chain.role === "agent") ? (
          <Problem>
            The KYC officer did not approve this wallet with this identity and country. Do not
            register it. Ask for a new link from the officer.
          </Problem>
        ) : (
          turn(stage)
        )}
      </>
    );
  }

  function listed(): ReactNode {
    const other = request && s && !same(s.listedIdentity, request.identity);
    if (other) {
      return <Problem>This wallet is already on the list with another identity.</Problem>;
    }
    if (!s?.verified) {
      return (
        <Problem>
          This wallet is on the list, but the chain does not accept it. Its approval is missing or
          was withdrawn.
        </Problem>
      );
    }
    return (
      <>
        <h2>Approved</h2>
        <p>The chain confirms it: this wallet can receive and hold tokens.</p>
        <DataList label="Investor">
          <DataRow name="Wallet">
            <HexValue
              value={wallet!}
              what="investor's wallet"
              href={explorerUrl(chain.chainId, "address", wallet!)}
            />
          </DataRow>
          <DataRow name="On-chain identity">
            <HexValue
              value={s.listedIdentity}
              what="identity address"
              href={explorerUrl(chain.chainId, "address", s.listedIdentity)}
            />
          </DataRow>
        </DataList>
      </>
    );
  }

  function turn(at: Exclude<Stage, "listed">): ReactNode {
    if (chain.role !== TURN[at].role) return waiting();
    if (request && chain.role === "investor" && !same(chain.signer, request.wallet)) {
      return <Problem>This request is for another wallet. Connect that wallet to go on.</Problem>;
    }
    if (at === "create") {
      return (
        <Action
          chainId={chain.chainId}
          title="1. Create your on-chain identity"
          text="This is your membership card. It belongs to your wallet and holds no name or document."
          button="Create my identity"
          ask="Create your on-chain identity?"
          confirm="Create it now"
          busy={busy}
          onConfirm={() =>
            run(async (onSent) => {
              const identity = await chain.createIdentity(onSent);
              onRequest({ chainId: chain.chainId, wallet: chain.signer, identity });
            })
          }
        >
          <DataList label="What will be sent">
            <DataRow name="New identity, owned by">
              <HexValue value={chain.signer} what="your wallet" />
            </DataRow>
          </DataList>
        </Action>
      );
    }
    if (at === "sign") {
      return (
        <Sign
          request={request!}
          twice={!s?.claimHeld}
          busy={busy}
          onSign={(country) =>
            run(async () => {
              const { chainId, wallet, identity } = request!;
              const asked = { chainId, wallet, identity, country };
              const consent = await chain.signApproval(asked);
              const claim = s?.claimHeld ? undefined : await chain.signClaim(identity);
              onRequest({ ...asked, ...(claim && { signature: claim }), approval: consent });
            })
          }
        />
      );
    }
    if (at === "add") {
      return (
        <Action
          chainId={chain.chainId}
          title="3. Add the officer's signature"
          text="The KYC officer has signed. Adding the signature puts the approval on your identity."
          button="Add the signature"
          ask="Add the signature to your identity?"
          confirm="Add it now"
          busy={busy}
          onConfirm={() =>
            run((onSent) => chain.addClaim(request!.identity, request!.signature!, onSent))
          }
        >
          <DataList label="What will be sent">
            <DataRow name="To your identity">
              <HexValue value={request!.identity} what="identity address" />
            </DataRow>
            <DataRow name="Text of the approval">SIMULATED kyc</DataRow>
          </DataList>
        </Action>
      );
    }
    return (
      <Register
        chainId={chain.chainId}
        request={request!}
        busy={busy}
        onRegister={(country) =>
          run((onSent) => chain.register(request!.wallet, request!.identity, country, onSent))
        }
      />
    );
  }

  /** For everyone whose turn it is not: who is next, and the link to send them. */
  function waiting(): ReactNode {
    const { wait, to } = TURN[stage as Exclude<Stage, "listed">];
    if (!request) return <PasteLink wait={wait} onRequest={onRequest} />;
    const link = requestLink(base, request);
    return (
      <>
        <p>{wait} Send them this link. This page follows by itself.</p>
        <ShareLink label={`Link for ${to}`} link={link} />
      </>
    );
  }
}

function PasteLink({ wait, onRequest }: { wait: string; onRequest: (r: ApprovalRequest) => void }) {
  const [text, setText] = useState("");
  const parsed = parseRequest(text);
  return (
    <>
      <p>{wait} Open the link they send you, or paste it here.</p>
      <Field
        label="Link from the investor"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {text.trim() !== "" && (!parsed || "problem" in parsed) && (
        <Problem>{parsed ? parsed.problem : "This is not an approval link."}</Problem>
      )}
      <Button
        kind="main"
        disabled={!parsed || "problem" in parsed}
        onClick={() => parsed && "request" in parsed && onRequest(parsed.request)}
      >
        Open the request
      </Button>
    </>
  );
}

function ShareLink({ label, link }: { label: string; link: string }) {
  const [said, setSaid] = useState("");
  return (
    <>
      <Field
        label={label}
        hint="Everything in it becomes public on the chain."
        readOnly
        value={link}
        onFocus={(e) => e.target.select()}
      />
      <Button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(link);
            setSaid("Copied");
          } catch {
            setSaid("Select the link and copy it.");
          }
        }}
      >
        Copy the link
      </Button>
      <p role="status">{said}</p>
    </>
  );
}

/** A step that sends one transaction: what it is, one button, then its preview. */
function Action({
  chainId,
  title,
  text,
  button,
  ask,
  confirm,
  busy,
  onConfirm,
  children,
}: {
  chainId: number;
  title: string;
  text: string;
  button: string;
  ask: string;
  confirm: string;
  busy: boolean;
  onConfirm: () => void;
  children: ReactNode;
}) {
  const [preview, setPreview] = useState(false);
  return (
    <>
      <h2>{title}</h2>
      <p>{text}</p>
      <Button kind="main" disabled={busy} onClick={() => setPreview(true)}>
        {button}
      </Button>
      {preview && (
        <PreviewDialog
          title={ask}
          confirm={confirm}
          onCancel={() => setPreview(false)}
          onConfirm={() => {
            setPreview(false);
            onConfirm();
          }}
        >
          {children}
          <PublicNote chainId={chainId} />
        </PreviewDialog>
      )}
    </>
  );
}

const COUNTRY_HINT = "The ISO 3166 country number. Pakistan is 586. It is public on the chain.";

function Sign({
  request,
  twice,
  busy,
  onSign,
}: {
  request: ApprovalRequest;
  /** The identity needs the claim too, so the wallet asks a second time. */
  twice: boolean;
  busy: boolean;
  onSign: (country: number) => void;
}) {
  const [checked, setChecked] = useState(false);
  const [text, setText] = useState("");
  const [preview, setPreview] = useState(false);
  const country = countryNumber(text);
  return (
    <>
      <h2>2. Check the person, then sign</h2>
      <Notice>
        In this version the check is simulated. Keep documents and names out of this page: only the
        country number is stored.
      </Notice>
      <Notice>
        Use a separate officer key for each network, and never use the public network's key on a
        practice copy. The code for the identity does not say which network it is for.
      </Notice>
      <Field
        label="Country of the investor"
        hint={COUNTRY_HINT}
        inputMode="numeric"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <Tick
        label="I have checked this person, and this wallet is theirs"
        checked={checked}
        onChange={setChecked}
      />
      <Button
        kind="main"
        disabled={busy || !checked || country === undefined}
        onClick={() => setPreview(true)}
      >
        Sign the approval
      </Button>
      {preview && country !== undefined && (
        <PreviewDialog
          title="Sign this approval?"
          confirm="Sign now"
          onCancel={() => setPreview(false)}
          onConfirm={() => {
            setPreview(false);
            onSign(country);
          }}
        >
          <p>
            {twice
              ? "Your wallet asks twice. First it shows this wallet, identity and country; then a code for the identity."
              : "Your wallet shows this wallet, identity and country."}{" "}
            Signing is free and sends nothing.
          </p>
          <DataList label="What will be signed">
            <DataRow name="Wallet">
              <HexValue value={request.wallet} what="investor's wallet" />
            </DataRow>
            <DataRow name="Country">{country}</DataRow>
            <DataRow name="Identity">
              <HexValue value={request.identity} what="identity address" />
            </DataRow>
            <DataRow name="Text of the approval">SIMULATED kyc</DataRow>
          </DataList>
        </PreviewDialog>
      )}
    </>
  );
}

function Register({
  chainId,
  request,
  busy,
  onRegister,
}: {
  chainId: number;
  request: ApprovalRequest;
  busy: boolean;
  onRegister: (country: number) => void;
}) {
  const country = request.country!; // signed by the officer, so nobody types it here
  return (
    <Action
      chainId={chainId}
      title="4. Put the investor on the list"
      text="The approval is on the identity, and the chain confirms the officer's signature."
      button="Register the investor"
      ask="Register this investor?"
      confirm="Register now"
      busy={busy}
      onConfirm={() => onRegister(country)}
    >
      <DataList label="What will be sent">
        <DataRow name="Wallet">
          <HexValue value={request.wallet} what="investor's wallet" />
        </DataRow>
        <DataRow name="Identity">
          <HexValue value={request.identity} what="identity address" />
        </DataRow>
        <DataRow name="Country">{country}</DataRow>
      </DataList>
    </Action>
  );
}
