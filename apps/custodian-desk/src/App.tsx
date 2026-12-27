import { Button, Field, Page, networkLine, useKeepFocus } from "@rwa-vault/ui";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Alarm, alarmOf } from "./Alarm.js";
import { Book } from "./Book.js";
import { Key } from "./Key.js";
import { Today } from "./Today.js";
import { Weigh } from "./Weigh.js";
import type { Desk, Status } from "./api.js";
import { Problem, useWork } from "./common.js";

const PAGES = [
  { hash: "#today", name: "Today", title: "Today" },
  { hash: "#weigh", name: "Weigh and sign", title: "Weigh and sign" },
  { hash: "#book", name: "Slip book", title: "Slip book" },
  { hash: "#key", name: "Signing key", title: "Signing key" },
] as const;

function useHash(): string {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const read = () => setHash(window.location.hash);
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  return hash;
}

/** Screen S1, the custodian desk (T8.6). `open` makes the connection from the typed code. */
export function App({ open }: { open: (code: string) => Desk }) {
  const [client] = useState(() => new QueryClient());
  const [entered, setEntered] = useState<{ desk: Desk; status: Status }>();
  return (
    <QueryClientProvider client={client}>
      <div className="desk">
        {entered ? (
          <Open desk={entered.desk} first={entered.status} />
        ) : (
          <Door
            onCode={async (code) => {
              const desk = open(code);
              setEntered({ desk, status: await desk.status() });
            }}
          />
        )}
      </div>
    </QueryClientProvider>
  );
}

function Door({ onCode }: { onCode: (code: string) => Promise<void> }) {
  const [code, setCode] = useState("");
  const { busy, error, run } = useWork();
  return (
    <Page area="Custodian desk" network={networkLine()} title="Open the desk">
      <form
        className="step"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => onCode(code.trim()));
        }}
      >
        <p>
          The signing program shows a code in its window each time it starts. It proves that you are
          at this computer.
        </p>
        <Field
          label="Code"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <Button kind="main" type="submit" disabled={busy || !code.trim()}>
          Open the desk
        </Button>
        {error && <Problem>{error.message}</Problem>}
      </form>
    </Page>
  );
}

function Open({ desk, first }: { desk: Desk; first: Status }) {
  const hash = useHash();
  const query = useQuery({
    queryKey: ["status"],
    queryFn: () => desk.status(),
    initialData: first,
    retry: false,
    refetchInterval: 5_000,
  });
  const status = query.data;
  const refresh = () => query.refetch();
  const alarm = alarmOf(status.lots);
  // A new custodian first makes the key and registers it, and then sees that it worked.
  const [start] = useState(first.key?.isRegistered ? PAGES[0] : PAGES[3]);
  const page = status.key ? (PAGES.find((p) => p.hash === hash) ?? start) : PAGES[3];
  const ref = useKeepFocus<HTMLDivElement>(alarm ? alarm.check : page.hash);
  return (
    <Page
      area="Custodian desk"
      network={networkLine(status.chainId)}
      title={alarm ? "Stop" : page.title}
    >
      <div ref={ref}>
        {alarm ? (
          <Alarm key={alarm.asset} desk={desk} lot={alarm} onChange={refresh} />
        ) : (
          <>
            {status.key && (
              <nav className="pages" aria-label="Pages">
                {PAGES.map((p) => (
                  <a key={p.hash} href={p.hash} aria-current={p === page ? "page" : undefined}>
                    {p.name}
                  </a>
                ))}
              </nav>
            )}
            {trouble()}
            {body()}
          </>
        )}
      </div>
    </Page>
  );

  function trouble() {
    if (query.isError) return <Problem>{query.error.message}</Problem>;
    if (!status.problem) return null;
    return (
      <Problem>
        {status.problem.code === "DeploymentMissing"
          ? "There are no contracts on this network yet, so no lot can be shown. You can still create and register the signing key."
          : `The chain cannot be read, so nothing can be signed now. ${status.problem.message}`}
      </Problem>
    );
  }

  function body() {
    switch (page.hash) {
      case "#key":
        return <Key desk={desk} status={status} onChange={refresh} />;
      case "#weigh":
        return <Weigh desk={desk} lots={status.lots} onChange={refresh} />;
      case "#book":
        return <Book desk={desk} lots={status.lots} />;
      default:
        return <Today desk={desk} status={status} onChange={refresh} />;
    }
  }
}
