import { Button, DataList, DataRow, HexValue, Notice, PreviewDialog } from "@rwa-vault/ui";
import { useState } from "react";
import type { Desk, KeyState, Status } from "./api.js";
import { Problem, useWork } from "./common.js";

/** 6. First use: make the signing key, then register its public half. */
export function Key({
  desk,
  status,
  onChange,
}: {
  desk: Desk;
  status: Status;
  onChange: () => Promise<unknown>;
}) {
  const [preview, setPreview] = useState(false);
  const { busy, error, run } = useWork();
  const { key } = status;
  const isPublic = status.chainId !== 31337;
  const go = (work: () => Promise<unknown>) => {
    setPreview(false);
    void run(async () => {
      await work();
      await onChange();
    });
  };
  return (
    <section className="step">
      {key ? registered(key) : create()}
      {error && <Problem>{error.message}</Problem>}
    </section>
  );

  function create() {
    return (
      <>
        <h2>Create the signing key</h2>
        <p>
          The key is your pen: it signs every slip. It is made on this computer and stays in the
          folder named in the signing program&apos;s window. This page never sees it.
        </p>
        <Button kind="main" disabled={busy} onClick={() => setPreview(true)}>
          Create the key
        </Button>
        {preview && (
          <PreviewDialog
            title="Create the signing key?"
            confirm="Create it now"
            onCancel={() => setPreview(false)}
            onConfirm={() => go(() => desk.createKey())}
          >
            <p>
              Do this once. Keep the folder private and make a copy of it on a drive you lock away.
              If the key is lost, a new one has to be registered.
            </p>
          </PreviewDialog>
        )}
      </>
    );
  }

  function registered(k: KeyState) {
    const other = k.isRegistered ? undefined : k.registered;
    return (
      <>
        <h2>{k.isRegistered ? "The key is registered" : "Register the public half"}</h2>
        <p>
          {k.isRegistered
            ? "The operator's side checks your slips with this key."
            : "The operator checks your slips with the public half of your key. It can check a signature, never make one."}
        </p>
        <DataList label="Keys">
          <DataRow name="Your key" note="Read these letters to the operator to compare them">
            <HexValue value={k.hash} what="your key's fingerprint" />
          </DataRow>
          {other && (
            <DataRow name="Registered now">
              <HexValue value={other} what="the registered key's fingerprint" />
            </DataRow>
          )}
        </DataList>
        {k.isRegistered && isPublic && (
          <Notice>
            For the public network the file must also be committed to the project, so that everyone
            can check the slips.
          </Notice>
        )}
        {!k.isRegistered && (
          <Button kind="main" disabled={busy} onClick={() => setPreview(true)}>
            Register it
          </Button>
        )}
        {preview && (
          <PreviewDialog
            title="Register the public half?"
            confirm="Register it now"
            onCancel={() => setPreview(false)}
            onConfirm={() => go(() => desk.registerKey(other))}
          >
            <p>
              This writes the public half into the project folder. Nothing is sent to the chain.
            </p>
            {other && (
              <p>
                It takes the place of the key that is registered now. Slips signed with the old key
                are refused from then on.
              </p>
            )}
          </PreviewDialog>
        )}
      </>
    );
  }
}
