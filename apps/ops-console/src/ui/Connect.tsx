import { Button, Field } from "@rwa-vault/ui";
import { useState } from "react";
import type { EIP1193Provider, Hex } from "viem";
import type { SignerChoice } from "../onboarding/chain.js";
import { SignerRefused } from "../onboarding/send.js";
import { Problem } from "./common.js";

declare global {
  interface Window {
    ethereum?: EIP1193Provider;
  }
}

/** Never the library's own text: it repeats the RPC address, and any key in it (DBG-22). */
function sentence(e: unknown, kind: SignerChoice["kind"]): string {
  if (e instanceof SignerRefused) return e.message;
  if ((e as { code?: number })?.code === 4001) return "You refused this in the wallet.";
  return kind === "injected"
    ? "The wallet or its network did not answer. Open the wallet, check the network, then try again."
    : "No chain answered at this RPC URL. Check the address, and that the practice chain is running.";
}

/** One browser wallet button, and the test keys of the practice chain. */
export function Connect({
  title,
  who,
  onChoice,
}: {
  title: string;
  /** The roles this page is for, e.g. "agent or submitter". */
  who: string;
  onChoice: (choice: SignerChoice) => Promise<void>;
}) {
  const [rpcUrl, setRpcUrl] = useState("http://127.0.0.1:8545");
  const [key, setKey] = useState("");
  const [error, setError] = useState<string>();
  const go = async (choice: SignerChoice) => {
    setError(undefined);
    try {
      await onChoice(choice);
    } catch (e) {
      setError(sentence(e, choice.kind));
    }
  };
  return (
    <section className="step connect">
      <h2>{title}</h2>
      <Button
        kind="main"
        disabled={!window.ethereum}
        onClick={() => go({ kind: "injected", provider: window.ethereum! })}
      >
        Browser wallet
      </Button>
      {!window.ethereum && <p>No wallet was found in this browser.</p>}
      <div className="step-part">
        <h3>Practice chain on this computer</h3>
        <Field label="RPC URL" value={rpcUrl} onChange={(e) => setRpcUrl(e.target.value)} />
        <Field
          label={`Anvil test key (${who})`}
          hint="Only the public test keys that anvil prints. Never a real key."
          type="password"
          autoComplete="off"
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
        <Button
          disabled={!/^0x[0-9a-fA-F]{64}$/.test(key)}
          onClick={() => go({ kind: "anvil-dev-key", rpcUrl, privateKey: key as Hex })}
        >
          Use the test key
        </Button>
      </div>
      {error && <Problem>{error}</Problem>}
    </section>
  );
}
