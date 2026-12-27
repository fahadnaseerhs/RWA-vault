import {
  Button,
  DataList,
  DataRow,
  Field,
  Notice,
  PreviewDialog,
  StateLabel,
  formatTime,
  type LotState,
} from "@rwa-vault/ui";
import { useState } from "react";
import type { Desk, LotToday, Status } from "./api.js";
import { Problem, SaveSlip, grams, useWork } from "./common.js";

const STATES: readonly LotState[] = ["UNREGISTERED", "PENDING", "LIVE", "FROZEN"];

/** 1. Today: each lot, its last slip and until when that slip counts. */
export function Today({
  desk,
  status,
  onChange,
}: {
  desk: Desk;
  status: Status;
  onChange: () => Promise<unknown>;
}) {
  return (
    <div className="step">
      {status.lots.map((lot) => (
        <Lot key={lot.asset} desk={desk} lot={lot} onChange={onChange} />
      ))}
      <AddLot
        key={status.suggestion}
        desk={desk}
        suggestion={status.suggestion}
        onChange={onChange}
      />
    </div>
  );
}

function Lot({
  desk,
  lot,
  onChange,
}: {
  desk: Desk;
  lot: LotToday;
  onChange: () => Promise<unknown>;
}) {
  const { last, validUntil, now } = lot;
  const stale = validUntil !== undefined && now !== undefined && now > validUntil;
  return (
    <section className="step lot">
      <h2>{lot.asset}</h2>
      <StateLabel state={STATES[lot.state]!} stale={stale && !!lot.posted} />
      <DataList label={`Last slip of ${lot.asset}`}>
        <DataRow name="Last slip">
          {last ? `Slip ${last.seq}, ${grams(last.fine)}` : "None yet"}
        </DataRow>
        {last && <DataRow name="Weighed">{formatTime(BigInt(last.valuationTs))}</DataRow>}
        {last && validUntil !== undefined && (
          <DataRow name="Valid until" note={stale && "Weigh again: this time has passed"}>
            {formatTime(BigInt(validUntil))}
          </DataRow>
        )}
      </DataList>
      {lot.open.map((seq) => (
        <OpenSlip
          key={seq}
          desk={desk}
          asset={lot.asset}
          seq={seq}
          signed={lot.check !== "RESERVED_NOT_SIGNED"}
          onChange={onChange}
        />
      ))}
      {lot.open.length === 0 && (
        <a className="go" href="#weigh">
          Weigh this lot
        </a>
      )}
    </section>
  );
}

/** A slip that waits for the submitter, or a number whose signing stopped part-way. */
function OpenSlip({
  desk,
  asset,
  seq,
  signed,
  onChange,
}: {
  desk: Desk;
  asset: string;
  seq: number;
  signed: boolean;
  onChange: () => Promise<unknown>;
}) {
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const { busy, error, run } = useWork();
  return (
    <div className="step">
      <Notice>
        {signed
          ? `Slip ${seq} is not on the chain yet. The submitter has to post it before you can sign the next one.`
          : `Number ${seq} was taken but never signed. Cancel it; it is not used again.`}
      </Notice>
      <div className="q-actions">
        {signed && <SaveSlip desk={desk} slip={{ asset, seq }} />}
        <Button disabled={busy} onClick={() => setAsking(true)}>
          Cancel slip {seq}
        </Button>
      </div>
      {asking && (
        <PreviewDialog
          title={`Cancel slip ${seq}?`}
          confirm="Cancel it now"
          disabled={!reason.trim()}
          onCancel={() => setAsking(false)}
          onConfirm={() => {
            setAsking(false);
            void run(async () => {
              await desk.cancel(asset, seq, reason.trim());
              await onChange();
            });
          }}
        >
          <p>
            Cancel it only if the submitter has not posted it. Tell the submitter to throw the file
            away. The number is not used again.
          </p>
          <Field
            label="Why"
            hint="Kept in the slip book on this computer."
            maxLength={200}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </PreviewDialog>
      )}
      {error && <Problem>{error.message}</Problem>}
    </div>
  );
}

function AddLot({
  desk,
  suggestion,
  onChange,
}: {
  desk: Desk;
  suggestion: string | undefined;
  onChange: () => Promise<unknown>;
}) {
  const [name, setName] = useState(suggestion ?? "");
  const { busy, error, run } = useWork();
  return (
    <section className="step-part">
      <h2>Add a lot</h2>
      <p>Only lots on this list can be weighed and signed.</p>
      <Field
        label="Lot name"
        hint="Exactly as the operator wrote it, such as gold-lot-002."
        spellCheck={false}
        autoComplete="off"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <Button
        kind={suggestion ? "main" : "second"}
        disabled={busy || !name.trim()}
        onClick={() =>
          void run(async () => {
            await desk.addLot(name.trim());
            setName("");
            await onChange();
          })
        }
      >
        Add this lot
      </Button>
      {error && <Problem>{error.message}</Problem>}
    </section>
  );
}
