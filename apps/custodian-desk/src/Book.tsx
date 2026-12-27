import { formatTime } from "@rwa-vault/ui";
import { useQuery } from "@tanstack/react-query";
import type { BookSlip, Desk, LotToday } from "./api.js";
import { Problem, grams } from "./common.js";

const MARKS: Record<BookSlip["mark"], string> = {
  match: "Same on the chain",
  different: "DIFFERENT on the chain",
  absent: "Not on the chain",
  unknown: "On the chain, not in this book",
  unchecked: "Could not be checked",
};

const STATUS: Record<string, string> = {
  reserved: "Number taken, not signed",
  signed: "Signed",
  submitted: "From the chain",
  void: "Cancelled",
  acknowledged: "Cancelled, looked at",
};

/** 5. The slip book: every slip, the cancelled ones too, each compared with the chain. */
export function Book({ desk, lots }: { desk: Desk; lots: readonly LotToday[] }) {
  if (lots.length === 0) return <p>There is no lot on the list yet, so there are no slips.</p>;
  return (
    <div className="step">
      {lots.map((l) => (
        <LotBook key={l.asset} desk={desk} asset={l.asset} />
      ))}
    </div>
  );
}

function LotBook({ desk, asset }: { desk: Desk; asset: string }) {
  const book = useQuery({
    queryKey: ["book", asset],
    queryFn: () => desk.book(asset),
    retry: false,
    refetchInterval: 10_000,
  });
  return (
    <section className="step lot">
      <h2>{asset}</h2>
      {book.isError && <Problem>{book.error.message}</Problem>}
      {book.data?.slips.length === 0 && <p>No slip has been signed for this lot.</p>}
      {book.data && book.data.slips.length > 0 && (
        <table className="slips">
          <thead>
            <tr>
              <th scope="col">Slip</th>
              <th scope="col">Fine weight</th>
              <th scope="col">Weighed</th>
              <th scope="col">In the book</th>
              <th scope="col">Compared</th>
            </tr>
          </thead>
          <tbody>
            {book.data.slips.map((s) => (
              <tr key={s.seq}>
                <th scope="row">{s.seq}</th>
                <td data-name="Fine weight">{grams(s.fine)}</td>
                <td data-name="Weighed">{formatTime(BigInt(s.valuationTs))}</td>
                <td data-name="In the book">
                  {s.status ? STATUS[s.status] : "Missing"}
                  {s.reason && <span className="q-note">{s.reason}</span>}
                </td>
                <td data-name="Compared">{MARKS[s.mark]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
