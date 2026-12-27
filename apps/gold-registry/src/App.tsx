import {
  Button,
  DataList,
  DataRow,
  GrainBar,
  HexValue,
  Notice,
  Page,
  StateLabel,
  formatGrams,
  formatTime,
  networkLine,
  type BarMood,
} from "@rwa-vault/ui";
import { durationText } from "@rwa-vault/types";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { explorerLink, type Deployment } from "./network.js";
import type { Lot, Reading } from "./registry.js";

/** What the state means for a reader, in one or two plain sentences. */
export function meaning(lot: Lot): string {
  if (lot.state === "PENDING") {
    return "This lot is registered. No custodian slip has been accepted yet, so it has no tokens.";
  }
  if (lot.state === "FROZEN") {
    return "Issuing is stopped. Holders can still move the tokens they have.";
  }
  if (lot.stale) {
    return "The last slip is too old. No new tokens can be issued until a newer one is accepted. Holders can still move the tokens they have.";
  }
  return lot.issued >= lot.reserve
    ? "The whole reserve has been issued. No more tokens can be created on this slip."
    : "New tokens can be issued, but never more than the reserve.";
}

export function mood(lot: Lot): BarMood {
  if (lot.state !== "LIVE") return "still";
  return lot.stale ? "dimmed" : "live";
}

export function App({
  deployment,
  read,
}: {
  deployment: Deployment | undefined;
  read: () => Promise<Reading>;
}) {
  const q = useQuery({
    queryKey: ["registry", deployment?.chainId],
    queryFn: read,
    enabled: !!deployment,
    refetchInterval: 10_000,
    retry: 1,
  });
  return (
    <div className="registry">
      <Page network={networkLine(deployment?.chainId)} title="Gold registry" moon>
        {!deployment ? (
          <Notice>No gold registry has been deployed on this network yet.</Notice>
        ) : q.data ? (
          <>
            {q.isError && (
              <Notice kind="warning" role="status">
                The chain cannot be reached now. These are the figures of block{" "}
                {q.data.block.toString()}, read on {formatTime(q.data.time)}.
              </Notice>
            )}
            <Lots reading={q.data} deployment={deployment} />
          </>
        ) : q.isError ? (
          <div className="unread">
            <Notice kind="error" role="alert">
              The chain cannot be reached, so no figures are shown. This page tries again every ten
              seconds.
            </Notice>
            <Button kind="main" onClick={() => q.refetch()}>
              Try now
            </Button>
          </div>
        ) : (
          <p role="status">Reading the chain…</p>
        )}
      </Page>
    </div>
  );
}

/** The lot named in the address; a damaged address names none. */
function fromHash(): string {
  try {
    return decodeURIComponent(location.hash.slice(1));
  } catch {
    return "";
  }
}

function Lots({ reading, deployment }: { reading: Reading; deployment: Deployment }) {
  const [wanted, setWanted] = useState(fromHash);
  useEffect(() => {
    const on = () => setWanted(fromHash());
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  const { lots } = reading;
  const lot =
    lots.find((l) => l.name === wanted) ??
    lots.find((l) => l.token?.toLowerCase() === deployment.token.toLowerCase()) ??
    lots[0];
  return (
    <>
      {!reading.complete && (
        <Notice kind="warning">
          The list of lots could not be read in full. Some may be missing here.
        </Notice>
      )}
      {lot ? (
        <LotView key={lot.id} lot={lot} reading={reading} deployment={deployment} />
      ) : (
        <Notice>No gold lot is registered yet.</Notice>
      )}
      {lots.length > 1 && (
        <section className="block">
          <h2>All lots</h2>
          <ul className="lots">
            {lots.map((l) => (
              <li key={l.id}>
                <a href={`#${encodeURIComponent(l.name)}`} aria-current={l === lot || undefined}>
                  {l.name}
                </a>
                <StateLabel state={l.state} stale={l.stale} />
                <span>
                  {formatGrams(l.issued)} issued of {formatGrams(l.reserve)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function LotView({
  lot,
  reading,
  deployment,
}: {
  lot: Lot;
  reading: Reading;
  deployment: Deployment;
}) {
  const over = lot.issued > lot.reserve;
  const left = over ? 0n : lot.reserve - lot.issued;
  const open = lot.state === "LIVE" && !lot.stale;
  const link = (address: `0x${string}`) => explorerLink(deployment.chainId, address);
  return (
    <>
      <section className="lot" aria-label={lot.name}>
        <GrainBar
          reserve={lot.reserve}
          supply={lot.issued}
          mood={mood(lot)}
          label={`A gold bar made of grains. ${formatGrams(lot.issued)} of ${formatGrams(lot.reserve)} is bright: that is the part issued as tokens.`}
        />
        <div className="lot-facts">
          <div className="lot-state">
            <h2>{lot.name}</h2>
            <StateLabel state={lot.state} stale={lot.stale} />
            <p>{meaning(lot)}</p>
          </div>
          <dl className="figures">
            <div>
              <dt>
                <span className="q-key q-key-all" />
                Fine gold in reserve
              </dt>
              <dd data-testid="reserve">{formatGrams(lot.reserve)}</dd>
            </div>
            <div>
              <dt>
                <span className="q-key" />
                Issued as tokens
              </dt>
              <dd data-testid="issued">{formatGrams(lot.issued)}</dd>
            </div>
            <div>
              <dt>
                <span className="q-key q-key-dim" />
                {open ? "Can still be issued" : "Not issued"}
              </dt>
              <dd data-testid="left">{formatGrams(left)}</dd>
            </div>
          </dl>
        </div>
      </section>
      {over && (
        <Notice kind="error" role="alert">
          More tokens exist than the gold in the last slip. No new tokens can be issued.
        </Notice>
      )}
      <Notice kind="warning">
        The custodian states this reserve. Nobody independent has checked it yet.
      </Notice>
      <div className="proof">
        <section className="block">
          <h2>Last custodian slip</h2>
          {lot.slip === 0n ? (
            <p>None accepted yet.</p>
          ) : (
            <DataList>
              <DataRow name="Slip number">
                <span data-testid="slip">{lot.slip.toString()}</span>
              </DataRow>
              <DataRow name="Dated">{formatTime(lot.slipTime)}</DataRow>
              <DataRow name={lot.stale ? "Was valid until" : "Valid until"}>
                {formatTime(lot.slipTime + lot.window)}
                <span className="q-note">A slip counts for {durationText(lot.window)}.</span>
              </DataRow>
            </DataList>
          )}
        </section>
        <section className="block">
          <h2>Check it yourself</h2>
          <DataList>
            {lot.token && (
              <DataRow name="Gold token" note="One token is one fine gram.">
                <HexValue value={lot.token} what="token address" href={link(lot.token)} />
              </DataRow>
            )}
            <DataRow name="Registry contract">
              <HexValue
                value={deployment.assetRegistry}
                what="registry address"
                href={link(deployment.assetRegistry)}
              />
            </DataRow>
            <DataRow name="Slip record contract">
              <HexValue
                value={reading.source}
                what="slip record address"
                href={link(reading.source)}
              />
            </DataRow>
            <DataRow name="Hash of the lot's papers">
              <HexValue value={lot.metadataHash} what="metadata hash" />
            </DataRow>
            <DataRow name="Read at block" note={formatTime(reading.time)}>
              <span data-testid="block">{reading.block.toString()}</span>
            </DataRow>
          </DataList>
          {!link(deployment.assetRegistry) && (
            <p className="q-hint">This practice chain has no public explorer to link to.</p>
          )}
        </section>
      </div>
    </>
  );
}
