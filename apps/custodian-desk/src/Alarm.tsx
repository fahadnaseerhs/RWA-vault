import { Button, DataList, DataRow, Field, PreviewDialog } from "@rwa-vault/ui";
import { useState } from "react";
import type { Desk, LotToday } from "./api.js";
import { Problem, grams, useWork } from "./common.js";

/** Why the desk stops, and what a person has to do. Only the first can be settled here. */
const ALARMS: Record<string, { readonly title: string; readonly say: string }> = {
  VOID_SLIP_ON_CHAIN: {
    title: "A cancelled slip is on the chain",
    say: "Someone posted a slip that you cancelled. Find out who, and tell the operator. After you write down what happened, weigh the lot and sign the next slip with the true weight.",
  },
  KEY_INCIDENT: {
    title: "The chain holds another slip under your number",
    say: "The slip on the chain is not the one in your book. Someone else may have your key. Sign nothing. Tell the operator now, so that this key is no longer accepted.",
  },
  BOOK_BEHIND_CHAIN: {
    title: "The chain is ahead of your slip book",
    say: "The chain holds a slip that is not in your book. The book may be lost, or someone else may have signed. Sign nothing. Tell the operator, and restore the book from your copy of the folder.",
  },
  BookIntegrityError: {
    title: "The slip book was changed",
    say: "A line in the book was edited, removed or moved. Sign nothing. Tell the operator, and restore the book from your copy of the folder.",
  },
};

export const alarmOf = (lots: readonly LotToday[]) =>
  lots.find((l) => Object.hasOwn(ALARMS, l.check));

/** Stands in the place of every page while it lasts. */
export function Alarm({
  desk,
  lot,
  onChange,
}: {
  desk: Desk;
  lot: LotToday;
  onChange: () => Promise<unknown>;
}) {
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState(false);
  const { busy, error, run } = useWork();
  const { title, say } = ALARMS[lot.check]!;
  const a = lot.alarm;
  return (
    <section className="step" role="alert">
      <h2>{title}</h2>
      <p>{say}</p>
      <DataList label="What was found">
        <DataRow name="Lot">{lot.asset}</DataRow>
        {a && <DataRow name="Slip">{a.seq}</DataRow>}
        {a && <DataRow name="Weight on the cancelled slip">{grams(a.cancelled)}</DataRow>}
        {a && <DataRow name="Weight on the chain">{grams(a.onChain)}</DataRow>}
      </DataList>
      {a ? (
        <>
          <Field
            label="What happened"
            hint="Kept in the slip book on this computer."
            maxLength={200}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <Button kind="main" disabled={busy || !reason.trim()} onClick={() => setPreview(true)}>
            I have looked at this
          </Button>
        </>
      ) : (
        <Button
          kind="main"
          disabled={busy}
          onClick={() => void run(async () => void (await onChange()))}
        >
          Check again
        </Button>
      )}
      {preview && a && (
        <PreviewDialog
          title={`Write this down for slip ${a.seq}?`}
          confirm="Write it in the slip book"
          onCancel={() => setPreview(false)}
          onConfirm={() => {
            setPreview(false);
            void run(async () => {
              await desk.acknowledge(lot.asset, a.seq, reason.trim());
              await onChange();
            });
          }}
        >
          <p>The line stays in the book for good. Signing is possible again after it.</p>
          <DataList label="What will be written">
            <DataRow name="What happened">{reason.trim()}</DataRow>
          </DataList>
        </PreviewDialog>
      )}
      {error && <Problem>{error.message}</Problem>}
    </section>
  );
}
