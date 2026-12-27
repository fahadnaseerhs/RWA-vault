import {
  Button,
  DataList,
  DataRow,
  Field,
  Notice,
  StepList,
  formatTime,
  useKeepFocus,
} from "@rwa-vault/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { Bar, Desk, DeskError, LotToday, Review, SlipFile, Weighing } from "./api.js";
import { Problem, SaveSlip, grams, useWork } from "./common.js";

const STEPS = ["Weigh", "Review and sign", "Hand over"] as const;
const EMPTY: Bar = { serial: "", refiner: "", gross: "", fineness: "" };
/** Each row keeps its own number, so removing one does not mix up the others. */
type Row = Bar & { readonly id: number };

/** 2 to 4: weigh, read one sentence and sign it, hand the file over. */
export function Weigh({
  desk,
  lots,
  onChange,
}: {
  desk: Desk;
  lots: readonly LotToday[];
  onChange: () => Promise<unknown>;
}) {
  const [asset, setAsset] = useState(lots.length === 1 ? lots[0]!.asset : "");
  const [rows, setRows] = useState<readonly Row[]>([{ ...EMPTY, id: 1 }]);
  const [scale, setScale] = useState("");
  const [calibrated, setCalibrated] = useState("");
  const [reason, setReason] = useState("");
  const [asked, setAsked] = useState(false);
  const [review, setReview] = useState<Review>();
  const [taken, setTaken] = useState<number>();
  const [slip, setSlip] = useState<SlipFile>();
  const { busy, error, run } = useWork();

  const step = slip ? 2 : review ? 1 : 0;
  const ref = useKeepFocus<HTMLDivElement>(step, busy);
  const lot = lots.find((l) => l.asset === asset);
  const bars = rows.map(({ id: _, ...bar }) => bar);
  const needsReason = asked || bars.length === 0;

  const read = () =>
    run(async () => {
      const w: Weighing = { asset, bars, scale, calibrated, reason };
      try {
        setReview(await desk.review(w));
      } catch (e) {
        if ((e as DeskError).code === "ReasonMissing") setAsked(true);
        throw e;
      }
    });

  const sign = (r: Review) =>
    run(async () => {
      setTaken(undefined);
      try {
        const done = await desk.sign(r.id);
        if (done.signed) setSlip(done.slip);
        else {
          setTaken(r.seq);
          setReview(done.review);
        }
      } catch (e) {
        setReview(undefined); // what was reviewed cannot be used twice
        throw e;
      } finally {
        await onChange();
      }
    });

  function next() {
    setSlip(undefined);
    setReview(undefined);
    setTaken(undefined);
    setAsked(false);
    setReason("");
  }

  return (
    <div className="desk-body" ref={ref}>
      <StepList steps={STEPS} current={step} />
      <div className="step">
        {slip ? handOver(slip) : review ? sentence(review) : form()}
        {error && <Problem>{error.message}</Problem>}
      </div>
    </div>
  );

  function form() {
    if (lots.length === 0) {
      return (
        <>
          <h2>No lot to weigh</h2>
          <p>
            Add the lot first, on <a href="#today">Today</a>.
          </p>
        </>
      );
    }
    return (
      <>
        <h2>Weigh the lot</h2>
        {lots.length > 1 && (
          <fieldset className="choice">
            <legend>Lot</legend>
            {lots.map((l) => (
              <label key={l.asset} className="q-tick">
                <input
                  type="radio"
                  name="lot"
                  checked={l.asset === asset}
                  onChange={() => setAsset(l.asset)}
                />
                <span>{l.asset}</span>
              </label>
            ))}
          </fieldset>
        )}
        {rows.map((row, i) => (
          <BarRow
            key={row.id}
            number={i + 1}
            bar={row}
            onChange={(bar) => setRows(rows.map((r) => (r === row ? { ...bar, id: r.id } : r)))}
            onRemove={() => setRows(rows.filter((r) => r !== row))}
          />
        ))}
        {rows.length === 0 && <Notice>The lot is empty. The slip will say zero fine grams.</Notice>}
        <Button
          onClick={() =>
            setRows([...rows, { ...EMPTY, id: Math.max(0, ...rows.map((r) => r.id)) + 1 }])
          }
        >
          Add a bar
        </Button>
        {rows.length > 0 && (
          <div className="pair">
            <Field
              label="Scale"
              hint="Its name or number."
              value={scale}
              onChange={(e) => setScale(e.target.value)}
            />
            <Field
              label="Last calibrated"
              type="date"
              value={calibrated}
              onChange={(e) => setCalibrated(e.target.value)}
            />
          </div>
        )}
        {needsReason && (
          <Field
            label="Reason for the new weight"
            hint="Kept in the slip book on this computer. A lower weight is fine when it is true."
            maxLength={200}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        )}
        <DataList label="Worked out by the desk">
          <DataRow name="Lot">{asset || "Choose one"}</DataRow>
          <DataRow name="Fine weight">
            <Total desk={desk} bars={bars} />
          </DataRow>
          <DataRow name="Slip number">{lot?.nextSeq ?? "—"}</DataRow>
        </DataList>
        {lot && lot.open.length > 0 && (
          <Notice>
            Slip {lot.open.join(", ")} is still open. Finish it on <a href="#today">Today</a> first.
          </Notice>
        )}
        <p className="q-hint">
          The list of bars and the scale stay on this computer. The slip carries only the total.
        </p>
        <Button
          kind="main"
          disabled={busy || !lot || lot.open.length > 0}
          onClick={() => void read()}
        >
          Review the slip
        </Button>
      </>
    );
  }

  function sentence(r: Review) {
    const figure = grams(r.fine).replace(/ g$/, "");
    return (
      <>
        <h2>Read this, then sign</h2>
        {taken !== undefined && (
          <Notice kind="warning" role="status">
            Slip {taken} was taken by another window. Nothing was signed here. Read the new number.
          </Notice>
        )}
        <p className="oath">
          I confirm {figure} fine grams in lot {r.asset}, slip {r.seq}, weighed{" "}
          {formatTime(BigInt(r.valuationTs))}.
        </p>
        <DataList label="About this slip">
          <DataRow name="Bars">{r.bars}</DataRow>
          {r.last && <DataRow name={`Slip ${r.last.seq} said`}>{grams(r.last.fine)}</DataRow>}
          {r.reason && <DataRow name="Reason">{r.reason}</DataRow>}
          <DataRow name="Checked by">Not in version 1: one person signs</DataRow>
        </DataList>
        <p>
          The custodian is simulated and there is no independent accountant. Your signature is the
          only statement that the gold is there.
        </p>
        <div className="q-actions">
          <Button kind="main" disabled={busy} onClick={() => void sign(r)}>
            Sign slip
          </Button>
          <Button
            disabled={busy}
            onClick={() => {
              setReview(undefined);
              setTaken(undefined);
            }}
          >
            Go back and change
          </Button>
        </div>
      </>
    );
  }

  function handOver(s: SlipFile) {
    return (
      <>
        <h2>Slip {s.seq} is signed</h2>
        <p>
          Give this file to the submitter, who posts it to the chain. This desk sends nothing
          itself.
        </p>
        <DataList label="The file">
          <DataRow name="Name">{s.name}</DataRow>
        </DataList>
        <div className="q-actions">
          <SaveSlip desk={desk} slip={s} main />
          <Button onClick={next}>Done</Button>
        </div>
      </>
    );
  }
}

/** The signing program does the sum, so the figure here is the one that will be signed. */
function Total({ desk, bars }: { desk: Desk; bars: readonly Bar[] }) {
  const total = useQuery({
    queryKey: [
      "total",
      bars.map((b) => [b.gross, b.fineness, !!b.serial.trim(), !!b.refiner.trim()]),
    ],
    queryFn: () => desk.total(bars),
    retry: false,
    staleTime: Infinity,
  });
  return total.data ? grams(total.data.fine) : "Fill in every bar";
}

function BarRow({
  number,
  bar,
  onChange,
  onRemove,
}: {
  number: number;
  bar: Bar;
  onChange: (bar: Bar) => void;
  onRemove: () => void;
}) {
  const field = (key: keyof Bar, label: string, decimal = false) => (
    <Field
      label={label}
      value={bar[key]}
      autoComplete="off"
      spellCheck={false}
      maxLength={200}
      {...(decimal && { inputMode: "decimal" })}
      onChange={(e) => onChange({ ...bar, [key]: e.target.value })}
    />
  );
  return (
    <fieldset className="bar">
      <legend>Bar {number}</legend>
      {field("serial", "Serial number")}
      {field("refiner", "Refiner")}
      {field("gross", "Gross weight in grams", true)}
      {field("fineness", "Fineness", true)}
      <Button kind="text" onClick={onRemove}>
        Remove bar {number}
      </Button>
    </fieldset>
  );
}
