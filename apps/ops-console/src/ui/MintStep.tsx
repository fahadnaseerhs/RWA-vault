import { FIXTURE_RECEIPT_LINE, assetIdOf, type OnboardingInput } from "@rwa-vault/types";
import {
  Button,
  Check,
  DataList,
  DataRow,
  HexValue,
  Notice,
  PreviewDialog,
  StateLabel,
  formatGrams,
  useKeepFocus,
} from "@rwa-vault/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { Hex } from "viem";
import { signerRole, type OnboardingChain } from "../onboarding/chain.js";
import { admittedMismatch, mintPreflight, stateBranch } from "../onboarding/logic.js";
import { failureSentence } from "../onboarding/send.js";
import type { Verified } from "./AttestationStep.js";
import { Problem, PublicNote, Sent, Unread } from "./common.js";

/** Step 4 — mint to the provider, then the receipt with the invariant (T6 spec §4.2). */
export function MintStep({
  chain,
  input,
  verified,
}: {
  chain: OnboardingChain;
  input: OnboardingInput;
  verified: Verified;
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
  const [preview, setPreview] = useState(false);
  const [sent, setSent] = useState<Hex>();
  const s = snap.data;
  const ref = useKeepFocus<HTMLElement>(s && s.totalSupply > 0n, busy);
  if (!s)
    return (
      <section className="step">
        <h2>4. Mint</h2>
        {snap.isError ? <Unread /> : <p>Reading the asset from chain…</p>}
      </section>
    );

  const branch = stateBranch(s, intended);
  const blocked = branch.kind === "mint" ? mintPreflight(s, intended) : undefined;
  const mismatch = branch.kind === "mint" ? admittedMismatch(verified.att, s) : undefined;
  const isAgent = signerRole(chain.signer, chain.deployment) === "agent";
  const canMint = branch.kind === "mint" && !busy && !blocked && !mismatch && isAgent;

  async function mint(now: bigint) {
    setPreview(false);
    setBusy(true);
    setError(undefined);
    try {
      setSent(await chain.mint(input.providerWallet, intended, setSent));
    } catch (e) {
      setError(failureSentence(e, now));
    } finally {
      setBusy(false);
      await snap.refetch();
    }
  }

  return (
    <section className="step" ref={ref}>
      <h2>4. Mint</h2>
      {snap.isError && <Unread />}
      {branch.kind === "refuse" && <Problem>{branch.sentence}</Problem>}
      {branch.kind === "mint" && (
        <>
          {blocked && <Problem>Cannot mint yet: {blocked}.</Problem>}
          {mismatch && <Problem>{mismatch}</Problem>}
          {!isAgent && <p>Only the agent key can mint. You are connected as the submitter.</p>}
          <Button kind="main" disabled={!canMint} onClick={() => setPreview(true)}>
            Mint {formatGrams(intended)} to the provider
          </Button>
          {preview && canMint && (
            <PreviewDialog
              title="Create these tokens?"
              confirm="Create the tokens"
              onCancel={() => setPreview(false)}
              onConfirm={() => void mint(s.now)}
            >
              <DataList label="What will be sent">
                <DataRow name="Lot">{input.assetId}</DataRow>
                <DataRow name="Tokens" note="One token is one fine gram">
                  {formatGrams(intended)}
                </DataRow>
                <DataRow name="Reserve">{formatGrams(s.reserve)}</DataRow>
                <DataRow name="To the provider">
                  <HexValue value={input.providerWallet} what="provider wallet" />
                </DataRow>
              </DataList>
              <PublicNote chainId={chain.chainId} />
            </PreviewDialog>
          )}
        </>
      )}
      {error && <Problem>{error}</Problem>}
      <Sent chainId={chain.chainId} hash={sent} waiting={busy} />
      {branch.kind === "already-live" && (
        <div className="step" role="group" aria-label="Receipt">
          <h3>Receipt</h3>
          <DataList>
            <DataRow name="State">
              <StateLabel state="LIVE" />
            </DataRow>
            <DataRow name="Reserve" note={`Exact value: ${s.reserve}`}>
              {formatGrams(s.reserve)}
            </DataRow>
            <DataRow name="Tokens issued" note={`Exact value: ${s.totalSupply}`}>
              {formatGrams(s.totalSupply)}
            </DataRow>
            <DataRow name="Slip number">{s.lastSeq.toString()}</DataRow>
          </DataList>
          <ul>
            <Check ok={s.totalSupply <= s.reserve}>
              Tokens issued are not more than the reserve
            </Check>
          </ul>
          <p className="q-hint">One token is one fine gram of gold.</p>
          {input.valuationBasis.source.startsWith("FIXTURE") && (
            <Notice kind="warning">{FIXTURE_RECEIPT_LINE}</Notice>
          )}
        </div>
      )}
    </section>
  );
}
