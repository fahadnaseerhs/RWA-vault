import {
  metadataHash,
  validateOnboardingInput,
  valuationSourceProblem,
  type OnboardingInput,
} from "@rwa-vault/types";
import { Button, Check, DataList, DataRow, Field, HexValue, Notice, TextArea } from "@rwa-vault/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { isAddress } from "viem";
import type { OnboardingChain } from "../onboarding/chain.js";
import { Problem } from "./common.js";

/**
 * Step 1 — the lot (T6 spec §4.2). The same validator as the script; Next stays disabled
 * until the provider wallet is `isVerified` on chain (AC-11).
 */
export function AssetStep({
  chain,
  onNext,
}: {
  chain: OnboardingChain;
  onNext: (input: OnboardingInput) => void;
}) {
  const [text, setText] = useState("");
  let issues: string[] = [];
  let input: OnboardingInput | undefined;
  if (text.trim()) {
    try {
      const r = validateOnboardingInput(JSON.parse(text));
      if (r.ok) input = r.value;
      else issues = r.issues.map((i) => `${i.path || "/"}: ${i.message}`);
    } catch {
      issues = ["The file is not valid JSON."];
    }
  }
  if (input) {
    for (const field of ["providerWallet", "token"] as const) {
      // Small letters only claim no checksum; a mixed-case address does (AC-20).
      if (!isAddress(input[field])) {
        issues.push(`${field}: ${input[field]} has a wrong checksum. Copy the address again.`);
      }
    }
    const source = valuationSourceProblem(input.valuationBasis.source, chain.chainId);
    if (source) issues.push(source);
    if (input.attestations.length !== 1) issues.push("MS1 takes exactly one attestation.");
    if (
      BigInt(input.grossWeight) * BigInt(input.fineness) !==
      BigInt(input.intendedSupply) * 10000n
    ) {
      issues.push("intendedSupply must equal grossWeight × fineness / 10000 (fine grams).");
    }
    if (input.token.toLowerCase() !== chain.deployment.token.toLowerCase()) {
      issues.push("This input is for a different token than the connected deployment.");
    }
  }
  const wallet = input?.providerWallet;
  const verified = useQuery({
    queryKey: ["isVerified", chain.chainId, wallet],
    queryFn: () => chain.isVerified(wallet!),
    enabled: !!wallet,
    refetchInterval: 5000,
  });
  const ready = !!input && issues.length === 0 && verified.data === true;

  return (
    <section className="step">
      <h2>1. Asset</h2>
      <Field
        label="Load input file"
        type="file"
        accept="application/json"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) setText(await f.text());
        }}
      />
      <TextArea
        label="Onboarding input"
        hint="Loaded from the file, or paste the JSON here."
        rows={12}
        spellCheck={false}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {issues.length > 0 && (
        <Notice kind="error" role="status">
          <ul>
            {issues.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        </Notice>
      )}
      {input && (
        <>
          <DataList label="Lot">
            <DataRow name="Lot">{input.assetId}</DataRow>
            <DataRow name="Provider wallet">
              <HexValue value={input.providerWallet} what="provider wallet" />
            </DataRow>
            <DataRow name="Metadata hash">
              <HexValue value={metadataHash(input)} what="metadata hash" />
            </DataRow>
          </DataList>
          {verified.data === undefined ? (
            !verified.isError && <p>Checking the provider wallet…</p>
          ) : (
            <ul>
              <Check ok={verified.data}>
                {verified.data ? (
                  "The provider wallet is KYC-verified"
                ) : (
                  <>
                    The provider wallet is not KYC-verified. <a href="#approve">Approve it first</a>
                    .
                  </>
                )}
              </Check>
            </ul>
          )}
        </>
      )}
      {verified.isError && <Problem>Could not read the identity registry.</Problem>}
      <Button kind="main" disabled={!ready} onClick={() => input && onNext(input)}>
        Next
      </Button>
    </section>
  );
}
