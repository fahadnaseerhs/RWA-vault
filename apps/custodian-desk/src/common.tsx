import { Button, Notice, formatGrams } from "@rwa-vault/ui";
import { useState, type ReactNode } from "react";
import type { Desk, SlipFile } from "./api.js";

export const grams = (fine: string) => formatGrams(BigInt(fine));

export function Problem({ children }: { children: ReactNode }) {
  return (
    <Notice kind="error" role="status">
      {children}
    </Notice>
  );
}

/** Runs one request at a time and keeps what went wrong for the page to show. */
export function useWork() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error>();
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    try {
      await work();
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

function save(slip: SlipFile) {
  const url = URL.createObjectURL(new Blob([slip.text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = slip.name;
  a.click();
  URL.revokeObjectURL(url);
}

/** Saves the slip as a file for the submitter; reads it from the program when it is not here. */
export function SaveSlip({
  desk,
  slip,
  main = false,
}: {
  desk: Desk;
  slip: SlipFile | { readonly asset: string; readonly seq: number };
  main?: boolean;
}) {
  const { busy, error, run } = useWork();
  return (
    <>
      <Button
        kind={main ? "main" : "second"}
        disabled={busy}
        onClick={() =>
          void run(async () =>
            save("text" in slip ? slip : await desk.slipFile(slip.asset, slip.seq)),
          )
        }
      >
        {main ? "Save the slip file" : `Save slip ${slip.seq} again`}
      </Button>
      {error && <Problem>{error.message}</Problem>}
    </>
  );
}
