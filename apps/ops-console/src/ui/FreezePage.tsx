import { assetIdOf } from "@rwa-vault/types";
import {
  Button,
  DataList,
  DataRow,
  Field,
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
import { AssetState, STATE_NAMES } from "../onboarding/logic.js";
import { failureSentence } from "../onboarding/send.js";
import { Problem, PublicNote, Sent } from "./common.js";

/**
 * Screen S3, freeze. It stops new tokens only: holders keep every right (ADR 0019 §6). The
 * agent can freeze; only the owners can undo it, so there is no unfreeze here.
 */
export function FreezePage({ chain }: { chain: OnboardingChain }) {
  const [lot, setLot] = useState(chain.deployment.assetRef ?? "");
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [sent, setSent] = useState<Hex>();
  const name = lot.trim();
  const why = reason.trim();
  const snap = useQuery({
    queryKey: ["snapshot", chain.chainId, name],
    queryFn: () => chain.snapshot(assetIdOf(name)),
    enabled: name !== "",
    refetchInterval: 4000,
  });
  const s = snap.data;
  const role = signerRole(chain.signer, chain.deployment);
  const canFreeze = role === "agent" && s?.state === AssetState.LIVE && why !== "" && !busy;

  const ref = useKeepFocus<HTMLElement>(s?.state, busy);

  async function freeze() {
    setPreview(false);
    setBusy(true);
    setError(undefined);
    setSent(undefined);
    try {
      setSent(await chain.freeze(assetIdOf(name), why, setSent));
    } catch (e) {
      setError(failureSentence(e, s?.now ?? 0n));
    } finally {
      setBusy(false);
      await snap.refetch();
    }
  }

  return (
    <section className="step connect" ref={ref}>
      <p>
        Freezing stops new tokens for one lot. Use it when something about the gold is in doubt.
      </p>
      {role !== "agent" && (
        <Notice>Only the agent can freeze a lot. You are connected as the {role}.</Notice>
      )}
      <Field
        label="Lot"
        value={lot}
        onChange={(e) => {
          setLot(e.target.value);
          setSent(undefined);
        }}
      />
      {snap.isError && <Problem>Could not read this lot from the chain.</Problem>}
      {s && (
        <DataList label="Lot now">
          <DataRow name="State">
            <StateLabel state={STATE_NAMES[s.state]} />
          </DataRow>
          <DataRow name="Tokens issued">{formatGrams(s.totalSupply)}</DataRow>
          <DataRow name="Reserve">{formatGrams(s.reserve)}</DataRow>
        </DataList>
      )}
      {s?.state === AssetState.FROZEN && (
        <Notice>
          No new tokens can be created. Only the owners can make it LIVE again, on the page{" "}
          <a href="#owners">Owner actions</a>.
        </Notice>
      )}
      <Field
        label="Reason"
        hint="Written on the chain for ever, where everyone can read it. No names."
        maxLength={200}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <Button kind="main" disabled={!canFreeze} onClick={() => setPreview(true)}>
        Freeze this lot
      </Button>
      {preview && canFreeze && (
        <PreviewDialog
          title="Freeze this lot?"
          confirm="Freeze it now"
          onCancel={() => setPreview(false)}
          onConfirm={() => void freeze()}
        >
          <p>
            No new tokens can be created. Holders can still send and redeem theirs. You cannot undo
            this: it needs the owners.
          </p>
          <DataList label="What will be sent">
            <DataRow name="Lot">{name}</DataRow>
            <DataRow name="Reason">{why}</DataRow>
          </DataList>
          <PublicNote chainId={chain.chainId} />
        </PreviewDialog>
      )}
      {error && <Problem>{error}</Problem>}
      <Sent chainId={chain.chainId} hash={sent} waiting={busy} />
    </section>
  );
}
