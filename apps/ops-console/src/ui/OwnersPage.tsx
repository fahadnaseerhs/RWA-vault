import {
  Button,
  DataList,
  DataRow,
  Field,
  HexValue,
  Notice,
  PreviewDialog,
  TextArea,
  useKeepFocus,
} from "@rwa-vault/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { getAddress, isAddress, type Hex } from "viem";
import { THRESHOLD } from "../deploy/safe.js";
import { failureSentence } from "../onboarding/send.js";
import {
  ACTIONS,
  AGENT_PLACES,
  actionCalls,
  actionTitle,
  type ActionKind,
  type OwnerAction,
} from "../owners/action.js";
import { USED, type OwnersChain } from "../owners/chain.js";
import { hoursOf, isLotName, ownerLink, type OwnerRequest } from "../owners/request.js";
import { Problem, PublicNote, Sent, Unread } from "./common.js";

/**
 * Screen S5, the owners (T6.4). One owner prepares an action and signs it, a second one opens
 * the link, signs and carries it out. One signature alone does nothing.
 */
export function OwnersPage({
  chain,
  request,
  base,
  onRequest,
  onLeave,
}: {
  chain: OwnersChain;
  request: OwnerRequest | undefined;
  /** The address of this page, for the link. */
  base: string;
  /** Undefined: back to the list of actions. */
  onRequest: (r: OwnerRequest | undefined) => void;
  /** Use another wallet. */
  onLeave: () => void;
}) {
  const number = chain.owners.findIndex((o) => o.toLowerCase() === chain.signer.toLowerCase()) + 1;
  const ref = useKeepFocus<HTMLDivElement>(request ? "action" : "list");
  return (
    <div className="step connect" ref={ref}>
      <p>
        Connected as Owner {number} <HexValue value={chain.signer} what="your address" />
      </p>
      <Button kind="text" onClick={onLeave}>
        Use another wallet
      </Button>
      {request ? (
        <Action
          key={ownerLink("", { ...request, signatures: [] })}
          chain={chain}
          request={request}
          number={number}
          base={base}
          onRequest={onRequest}
        />
      ) : (
        <Prepare chain={chain} onRequest={onRequest} />
      )}
    </div>
  );
}

const KINDS = Object.keys(ACTIONS) as ActionKind[];

function Prepare({
  chain,
  onRequest,
}: {
  chain: OwnersChain;
  onRequest: (r: OwnerRequest) => void;
}) {
  const [kind, setKind] = useState<ActionKind>();
  const [lot, setLot] = useState(chain.deployment.assetRef ?? "");
  const [hours, setHours] = useState("24");
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function read(k: ActionKind): Promise<OwnerAction | string> {
    if (k === "bind" || k === "unfreeze") {
      const name = lot.trim();
      return isLotName(name) ? { kind: k, lot: name } : "Write the lot's name, as registered.";
    }
    if (k === "window") {
      const n = hoursOf(hours);
      return n ? { kind: k, hours: n } : "Write a whole number of hours, from 1 to 8760.";
    }
    if (!isAddress(address.trim())) return "This is not a complete address.";
    const who = getAddress(address.trim());
    if (k !== "addAgent" && k !== "removeAgent") return { kind: k, address: who };
    const now = await chain.agentOn(who);
    const on = AGENT_PLACES.filter((p) => now.includes(p) === (k === "removeAgent"));
    return { kind: k, address: who, on };
  }

  async function prepare() {
    if (!kind) return;
    setBusy(true);
    setError(undefined);
    try {
      const action = await read(kind);
      if (typeof action === "string") return setError(action);
      await chain.check(action);
      onRequest({ chainId: chain.chainId, nonce: await chain.nonce(), action, signatures: [] });
    } catch (e) {
      setError(failureSentence(e, 0n));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h2>Prepare an action</h2>
      <p>Two of the three owners have to sign it. Preparing sends nothing.</p>
      <fieldset className="choice">
        <legend>What should happen</legend>
        {KINDS.map((k) => (
          <label key={k} className="q-tick">
            <input
              type="radio"
              name="action"
              checked={k === kind}
              onChange={() => {
                setKind(k);
                setError(undefined);
              }}
            />
            <span>{ACTIONS[k].name}</span>
          </label>
        ))}
      </fieldset>
      {kind && <p>{ACTIONS[kind].effect}</p>}
      {(kind === "bind" || kind === "unfreeze") && (
        <Field label="Lot" value={lot} onChange={(e) => setLot(e.target.value)} />
      )}
      {kind === "window" && (
        <Field
          label="Hours"
          inputMode="numeric"
          value={hours}
          onChange={(e) => setHours(e.target.value)}
        />
      )}
      {kind && !["bind", "unfreeze", "window"].includes(kind) && (
        <Field
          label={kind === "source" ? "Contract address" : "Wallet address"}
          spellCheck={false}
          autoComplete="off"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
        />
      )}
      <Button kind="main" disabled={!kind || busy} onClick={() => void prepare()}>
        Prepare this action
      </Button>
      {error && <Problem>{error}</Problem>}
    </>
  );
}

function Action({
  chain,
  request: r,
  number,
  base,
  onRequest,
}: {
  chain: OwnersChain;
  request: OwnerRequest;
  number: number;
  base: string;
  onRequest: (r: OwnerRequest | undefined) => void;
}) {
  const [preview, setPreview] = useState<"sign" | "send">();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [sent, setSent] = useState<Hex>();
  const [done, setDone] = useState(false);
  const ref = useKeepFocus<HTMLElement>(done, busy);
  const here = r.chainId === chain.chainId;
  const state = useQuery({
    queryKey: ["owners", chain.chainId, ownerLink("", r)],
    queryFn: async () => ({ nonce: await chain.nonce(), signers: await chain.signers(r) }),
    enabled: here && !done,
    refetchInterval: 4000,
  });
  const { action } = r;
  const calls = actionCalls(action, chain.deployment);
  const signers = state.data?.signers ?? [];
  const signed = (o: string) => signers.some((s) => s.toLowerCase() === o.toLowerCase());
  const mine = signed(chain.signer);
  const enough = signers.length >= THRESHOLD;
  const turn = state.data && state.data.nonce === r.nonce;
  const old = state.data && state.data.nonce > r.nonce;

  async function run(work: () => Promise<void>) {
    setPreview(undefined);
    setBusy(true);
    setError(undefined);
    try {
      await work();
    } catch (e) {
      setError(failureSentence(e, 0n));
    } finally {
      setBusy(false);
    }
  }
  const sign = () =>
    run(async () => {
      const signature = await chain.sign(r);
      onRequest({ ...r, signatures: [...r.signatures, signature] });
    });
  const carryOut = () =>
    run(async () => {
      await chain.carryOut(r, setSent);
      setDone(true);
    });

  const what = (
    <DataList label="What will change">
      {"address" in action && (
        <DataRow name={action.kind === "source" ? "Contract" : "Wallet"}>
          <HexValue value={action.address} what="the address in this action" />
          <span className="q-note">{action.address}</span>
        </DataRow>
      )}
      <DataRow name={calls.length === 1 ? "Contract to change" : "Contracts to change"}>
        {calls.map((c) => c.contract).join(", ")}
      </DataRow>
    </DataList>
  );

  if (!here) {
    return (
      <>
        <h2>{actionTitle(action)}</h2>
        <Problem>
          This link is for another network than your wallet. Change the network in the wallet, then
          load this page again.
        </Problem>
      </>
    );
  }
  return (
    <section className="step" ref={ref}>
      <h2>{done ? "The action is done" : actionTitle(action)}</h2>
      {done ? <p>{actionTitle(action)}.</p> : <p>{ACTIONS[action.kind].effect}</p>}
      {what}
      {done && (action.kind === "addAgent" || action.kind === "addSubmitter") && (
        <Notice>
          The other screens still know the old wallet. The operator has to change it in the
          project&apos;s addresses file.
        </Notice>
      )}
      {state.isError && !done && <Unread />}
      {old && !done && !busy && <Problem>{USED}</Problem>}
      {turn && !done && (
        <>
          <DataList label="Signatures">
            {chain.owners.map((o, i) => (
              <DataRow key={o} name={`Owner ${i + 1}`} note={signed(o) ? "Signed" : "Not signed"}>
                <HexValue value={o} what={`Owner ${i + 1}'s address`} />
              </DataRow>
            ))}
          </DataList>
          <p role="status">
            {signers.length} of {THRESHOLD} signatures.
          </p>
          {enough ? (
            <Button kind="main" disabled={busy} onClick={() => setPreview("send")}>
              Carry it out
            </Button>
          ) : mine ? (
            <TextArea
              label="Send this link to another owner"
              hint="They open it, connect their own wallet, and sign. It holds no secret."
              rows={5}
              readOnly
              value={ownerLink(base, r)}
              onFocus={(e) => e.currentTarget.select()}
            />
          ) : (
            <Button kind="main" disabled={busy} onClick={() => setPreview("sign")}>
              Sign as Owner {number}
            </Button>
          )}
        </>
      )}
      {busy && !sent && <p role="status">Working. If your wallet is open, it waits for you.</p>}
      {preview === "sign" && (
        <PreviewDialog
          title={`${actionTitle(action)}?`}
          confirm="Sign now"
          onCancel={() => setPreview(undefined)}
          onConfirm={() => void sign()}
        >
          <p>
            {ACTIONS[action.kind].effect} Signing is free and sends nothing. Your wallet shows the
            owner wallet as the contract, and one block of data.
          </p>
          {what}
        </PreviewDialog>
      )}
      {preview === "send" && (
        <PreviewDialog
          title={`${actionTitle(action)}?`}
          confirm="Carry it out now"
          onCancel={() => setPreview(undefined)}
          onConfirm={() => void carryOut()}
        >
          <p>{ACTIONS[action.kind].effect} Your wallet pays the network fee.</p>
          {what}
          <PublicNote chainId={chain.chainId} />
        </PreviewDialog>
      )}
      {error && <Problem>{error}</Problem>}
      <Sent chainId={chain.chainId} hash={sent} waiting={busy} />
      {!busy && (
        <Button kind="text" onClick={() => onRequest(undefined)}>
          {done || old ? "Prepare another action" : "Leave this action"}
        </Button>
      )}
    </section>
  );
}
