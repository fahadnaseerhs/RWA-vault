import { assetIdOf, metadataHash, type OnboardingInput } from "@rwa-vault/types";
import {
  Button,
  Check,
  DataList,
  DataRow,
  HexValue,
  Notice,
  PreviewDialog,
  StateLabel,
  Tick,
  formatDuration,
  formatGrams,
  formatTime,
} from "@rwa-vault/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { Hex } from "viem";
import { signerRole, type OnboardingChain } from "../onboarding/chain.js";
import {
  AssetState,
  STATE_NAMES,
  admitClauses,
  bindCalldata,
  bindingStatus,
  sourceRecord,
  stateBranch,
} from "../onboarding/logic.js";
import { failureSentence } from "../onboarding/send.js";
import type { Verified } from "./AttestationStep.js";
import { Problem, PublicNote, Sent } from "./common.js";

/**
 * Step 3 — register, bind, attest, admit. The state branch is re-read from chain on every
 * render. Clauses 2-4 are shown before anything is sent; a revert is shown as the §3.4
 * sentence, never as a selector or hex (AC-13). Submitting and admitting belong to two keys
 * (D3): each button works for its own role only, and Admit needs the on-chain record to be the
 * attestation verified on this page. Both show a preview first; going back sends nothing.
 */
export function AdmitStep({
  chain,
  input,
  verified,
  onNext,
}: {
  chain: OnboardingChain;
  input: OnboardingInput;
  verified: Verified;
  onNext: () => void;
}) {
  const assetId = assetIdOf(input.assetId);
  const intended = BigInt(input.intendedSupply);
  const snap = useQuery({
    queryKey: ["snapshot", chain.chainId, input.assetId],
    queryFn: () => chain.snapshot(assetId),
    refetchInterval: 4000,
  });
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<"submit" | "admit">();
  const [sent, setSent] = useState<Hex>();

  async function run(step: () => Promise<Hex>) {
    setBusy(true);
    setError(undefined);
    setSent(undefined);
    try {
      setSent(await step());
    } catch (e) {
      setError(failureSentence(e, snap.data?.now ?? BigInt(Math.floor(Date.now() / 1000))));
    } finally {
      setBusy(false);
      await snap.refetch();
    }
  }

  const s = snap.data;
  if (!s)
    return (
      <section className="step">
        <h2>3. Admit</h2>
        <p>Reading the asset from chain…</p>
      </section>
    );
  const branch = stateBranch(s, intended);
  const binding = bindingStatus(s, assetId, chain.deployment.token);
  const clauses = admitClauses(verified.att, s, intended);
  const role = signerRole(chain.signer, chain.deployment);
  const record = sourceRecord(verified.att, verified.envelopeHash, s);
  const blocked = busy || clauses.some((c) => !c.ok);
  const canSubmit = !blocked && role === "submitter" && record === "absent";
  const canAdmit = !blocked && role === "agent" && record === "recorded";
  // The slip may be newer than the newest block by a few seconds (T5.3a §2 point 4).
  const ahead = BigInt(verified.att.valuationTs) - s.now;
  const canGoOn = s.state === AssetState.LIVE && binding === "bound" && branch.kind !== "refuse";

  return (
    <section className="step">
      <h2>3. Admit</h2>
      {branch.kind === "refuse" && <Problem>{branch.sentence}</Problem>}
      {branch.kind === "register" && (
        <RegisterPanel
          input={input}
          busy={busy}
          isAgent={role === "agent"}
          onRegister={(hash) => run(() => chain.register(assetId, hash, input.assetId))}
        />
      )}
      {branch.kind !== "register" &&
        branch.kind !== "refuse" &&
        binding !== "bound" &&
        (binding === "unbound" ? (
          <div className="step-part">
            <p>
              Waiting for the owner multisig to bind the token. Ask the signers to execute this
              call, then re-check.
            </p>
            <DataList label="Call for the owners">
              <DataRow name="To">
                <HexValue value={chain.deployment.assetRegistry} what="contract address" />
              </DataRow>
              <DataRow name="Data">
                <HexValue value={bindCalldata(assetId, chain.deployment.token)} what="call data" />
              </DataRow>
            </DataList>
            <Button kind="main" onClick={() => snap.refetch()}>
              Re-check
            </Button>
          </div>
        ) : (
          <Problem>{binding}</Problem>
        ))}
      {branch.kind === "admit" && binding === "bound" && (
        <>
          <ul aria-label="Admission clauses">
            <Check ok>Clause 1: the custodian signature is valid</Check>
            {clauses.map((c) => (
              <Check key={c.clause} ok={c.ok}>
                Clause {c.clause}: {c.ok ? c.label : c.sentence}
              </Check>
            ))}
          </ul>
          {ahead > 0n && (
            <Notice>
              Waiting for the next block. The slip is dated {formatDuration(ahead)} after the newest
              one. This page checks again by itself.
            </Notice>
          )}
          {typeof record === "object" && <Problem>{record.sentence}</Problem>}
          <p>
            {record === "recorded" && "The recorded attestation matches the signed one. "}
            {record === "absent" && "The signed attestation is not recorded on chain yet. "}
            You are connected as the {role ?? "wrong key"}. The submitter records it; the agent
            admits it.
          </p>
          <div className="q-actions">
            <Button
              kind={role === "submitter" ? "main" : "second"}
              disabled={!canSubmit}
              onClick={() => setPreview("submit")}
            >
              Submit attestation
            </Button>
            <Button
              kind={role === "agent" ? "main" : "second"}
              disabled={!canAdmit}
              onClick={() => setPreview("admit")}
            >
              Admit
            </Button>
          </div>
          {preview === "submit" && canSubmit && (
            <PreviewDialog
              title="Submit this slip to the chain?"
              confirm="Submit now"
              onCancel={() => setPreview(undefined)}
              onConfirm={() => {
                setPreview(undefined);
                void run(() =>
                  chain.submitAttestation(
                    {
                      assetId,
                      reserve: BigInt(verified.att.reserve),
                      seq: BigInt(verified.att.seq),
                      valuationTs: BigInt(verified.att.valuationTs),
                    },
                    verified.envelopeHash,
                  ),
                );
              }}
            >
              <p>This records the custodian's slip. It creates no tokens.</p>
              <SlipRows input={input} verified={verified} />
              <PublicNote chainId={chain.chainId} />
            </PreviewDialog>
          )}
          {preview === "admit" && canAdmit && (
            <PreviewDialog
              title="Admit this lot?"
              confirm="Admit now"
              onCancel={() => setPreview(undefined)}
              onConfirm={() => {
                setPreview(undefined);
                void run(() => chain.admit(assetId, intended));
              }}
            >
              <p>The lot becomes LIVE. Tokens can then be minted, up to the reserve.</p>
              <SlipRows input={input} verified={verified} />
              <PublicNote chainId={chain.chainId} />
            </PreviewDialog>
          )}
        </>
      )}
      {error && <Problem>{error}</Problem>}
      <Sent chainId={chain.chainId} hash={sent} />
      <p>
        State <StateLabel state={STATE_NAMES[s.state]} />
      </p>
      <Button kind={canGoOn ? "main" : "second"} disabled={!canGoOn} onClick={onNext}>
        Next
      </Button>
    </section>
  );
}

function SlipRows({ input, verified }: { input: OnboardingInput; verified: Verified }) {
  return (
    <DataList label="What will be sent">
      <DataRow name="Lot">{input.assetId}</DataRow>
      <DataRow name="Reserve">{formatGrams(BigInt(verified.att.reserve))}</DataRow>
      <DataRow name="Slip number">{verified.att.seq}</DataRow>
      <DataRow name="Valuation time">{formatTime(BigInt(verified.att.valuationTs))}</DataRow>
    </DataList>
  );
}

/**
 * Shows exactly what `register` commits on chain (the slug, the eight hashed fields and the
 * metadataHash) and needs an explicit confirm before the agent signs (T6.1b ruling 1).
 */
function RegisterPanel({
  input,
  busy,
  isAgent,
  onRegister,
}: {
  input: OnboardingInput;
  busy: boolean;
  isAgent: boolean;
  onRegister: (hash: Hex) => void;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const vb = input.valuationBasis;
  const hash = metadataHash(input);
  const amount = (raw: string) => ({ text: formatGrams(BigInt(raw)), raw });
  const fields: { name: string; text: string; raw?: string }[] = [
    { name: "Lot", text: input.assetId },
    { name: "Description", text: input.description },
    { name: "Gross weight", ...amount(input.grossWeight) },
    { name: "Fineness (parts per 10,000)", text: String(input.fineness) },
    { name: "Price source", text: vb.source },
    { name: "Price currency", text: vb.currency },
    { name: "Price per fine gram, × 10^18", text: vb.unitValue },
    { name: "Custodian", text: input.custodianId },
  ];
  return (
    <div className="step-part" role="group" aria-label="Register">
      <p>
        Registering fixes these eight details on chain as one hash. They cannot be changed later.
      </p>
      <DataList>
        {fields.map((f) => (
          <DataRow key={f.name} name={f.name} note={f.raw && `Exact value: ${f.raw}`}>
            {f.text}
          </DataRow>
        ))}
        <DataRow name="Metadata hash">{hash}</DataRow>
      </DataList>
      <Tick
        label="I have checked these details against the custodian's documents"
        checked={confirmed}
        onChange={setConfirmed}
      />
      {!isAgent && <p>Only the agent key can register. You are connected as the submitter.</p>}
      <Button
        kind="main"
        disabled={busy || !confirmed || !isAgent}
        onClick={() => onRegister(hash)}
      >
        Register asset
      </Button>
    </div>
  );
}
