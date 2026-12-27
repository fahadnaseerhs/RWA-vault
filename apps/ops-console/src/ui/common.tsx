import { MS1_RESERVE_BANNER } from "@rwa-vault/types";
import { DataList, DataRow, HexValue, Notice, explorerUrl } from "@rwa-vault/ui";
import type { ReactNode } from "react";
import type { Hex } from "viem";
import { ANVIL_CHAIN_ID } from "../onboarding/custodian.js";

/** The ADR 0017 banner. It has no close control: it cannot be dismissed (AC-12). */
export function ReserveBanner() {
  return (
    <Notice kind="warning" role="alert">
      <span data-testid="ms1-banner">{MS1_RESERVE_BANNER}</span>
    </Notice>
  );
}

export function Problem({ children }: { children: ReactNode }) {
  return (
    <Notice kind="error" role="status">
      {children}
    </Notice>
  );
}

/** In a preview: on anything but the practice chain, sending is a real, public change (rule 8). */
export function PublicNote({ chainId }: { chainId: number }) {
  if (chainId === ANVIL_CHAIN_ID) return null;
  return (
    <Notice kind="warning">
      This is a public network. Everyone can see what you send, and it cannot be taken back.
    </Notice>
  );
}

/** On a page that shows figures from the chain, when it can no longer read them. */
export function Unread() {
  return (
    <Problem>
      The chain cannot be reached, so what you see may be out of date. This page tries again by
      itself.
    </Problem>
  );
}

/** The transaction just sent, with its explorer page where the network has one. */
export function Sent({
  chainId,
  hash,
  waiting = false,
}: {
  chainId: number;
  hash: Hex | undefined;
  /** Not in a block yet. */
  waiting?: boolean;
}) {
  if (!hash) return null;
  return (
    <DataList label="Sent">
      <DataRow name="Sent" note={waiting && "Waiting for the network to confirm it"}>
        <HexValue value={hash} what="transaction" href={explorerUrl(chainId, "tx", hash)} />
      </DataRow>
    </DataList>
  );
}
