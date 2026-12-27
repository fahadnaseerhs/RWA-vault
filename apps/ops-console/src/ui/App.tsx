import type { OnboardingInput } from "@rwa-vault/types";
import { HexValue, Page, StepList, networkLine, useKeepFocus } from "@rwa-vault/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { connectApproval, type ApprovalChain } from "../approval/chain.js";
import { parseRequest, requestLink } from "../approval/request.js";
import { connect, signerRole, type OnboardingChain } from "../onboarding/chain.js";
import { wasmVerify } from "../onboarding/clause1.js";
import { loadCustodianKey } from "../onboarding/custodian.js";
import { deploymentFor } from "../onboarding/deployments.js";
import { connectOwners, type OwnersChain } from "../owners/chain.js";
import { ownerLink, parseOwnerLink } from "../owners/request.js";
import { AdmitStep } from "./AdmitStep.js";
import { ApprovePage } from "./ApprovePage.js";
import { AssetStep } from "./AssetStep.js";
import { AttestationStep, type Verified } from "./AttestationStep.js";
import { Connect } from "./Connect.js";
import { DeployPage } from "./DeployPage.js";
import { FreezePage } from "./FreezePage.js";
import { MintStep } from "./MintStep.js";
import { OwnersPage } from "./OwnersPage.js";
import { Problem } from "./common.js";

const queryClient = new QueryClient();

const STEPS = ["Asset", "Attestation", "Admit", "Mint"] as const;

/** The four-step onboarding wizard, once connected. */
export function Wizard({ chain }: { chain: OnboardingChain }) {
  const [input, setInput] = useState<OnboardingInput>();
  const [verified, setVerified] = useState<Verified>();
  const [atMint, setAtMint] = useState(false);
  const current = !input ? 0 : !verified ? 1 : !atMint ? 2 : 3;
  const ref = useKeepFocus<HTMLDivElement>(current);
  return (
    <div className="console-body" ref={ref}>
      <div className="step">
        <StepList steps={STEPS} current={current} />
        <p>
          Connected as the {signerRole(chain.signer, chain.deployment)}{" "}
          <HexValue value={chain.signer} what="your address" />
        </p>
      </div>
      {step()}
    </div>
  );

  function step() {
    if (!input) return <AssetStep chain={chain} onNext={setInput} />;
    if (!verified) {
      return (
        <AttestationStep
          chain={chain}
          input={input}
          loadKey={loadCustodianKey}
          loadVerify={wasmVerify}
          onNext={setVerified}
        />
      );
    }
    if (!atMint)
      return (
        <AdmitStep chain={chain} input={input} verified={verified} onNext={() => setAtMint(true)} />
      );
    return <MintStep chain={chain} input={input} verified={verified} />;
  }
}

const PAGES = [
  { hash: "#onboard", name: "Onboard a lot", title: "Onboard an asset lot", area: "Operations" },
  {
    hash: "#approve",
    name: "Approve an investor",
    title: "Approve an investor",
    area: "Identity checks",
  },
  { hash: "#freeze", name: "Freeze a lot", title: "Freeze a lot", area: "Operations" },
  { hash: "#owners", name: "Owner actions", title: "Owner actions", area: "Owners" },
  { hash: "#deploy", name: "Deploy", title: "Deploy the contracts", area: "Operations" },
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

export function App() {
  const hash = useHash();
  const page = PAGES.find((p) => p.hash === hash.split("?")[0]) ?? PAGES[0];
  // Lots and approvals belong to different people, so each keeps its own wallet.
  const [lots, setLots] = useState<OnboardingChain>();
  const [approval, setApproval] = useState<ApprovalChain>();
  const [owners, setOwners] = useState<OwnersChain>();
  const [deployChain, setDeployChain] = useState<number>();
  const approving = page.hash === "#approve";
  const deploying = page.hash === "#deploy";
  const owning = page.hash === "#owners";
  const chainId = deploying
    ? deployChain
    : (owning ? owners : approving ? approval : lots)?.chainId;
  const ref = useKeepFocus<HTMLDivElement>(`${page.hash} ${chainId}`);
  return (
    <QueryClientProvider client={queryClient}>
      <div className="console" ref={ref}>
        <Page area={page.area} network={networkLine(chainId)} title={page.title}>
          <nav className="pages" aria-label="Pages">
            {PAGES.map((p) => (
              <a key={p.hash} href={p.hash} aria-current={p === page ? "page" : undefined}>
                {p.name}
              </a>
            ))}
          </nav>
          {deploying ? (
            <DeployPage onChain={setDeployChain} />
          ) : owning ? (
            own()
          ) : approving ? (
            approve()
          ) : (
            lot()
          )}
        </Page>
      </div>
    </QueryClientProvider>
  );

  function lot() {
    if (!lots) {
      return (
        <Connect
          title="Connect the agent or submitter key"
          who="agent or submitter"
          onChoice={async (c) => setLots(await connect(c, deploymentFor))}
        />
      );
    }
    return page.hash === "#freeze" ? <FreezePage chain={lots} /> : <Wizard chain={lots} />;
  }

  function own() {
    if (!owners) {
      return (
        <Connect
          title="Connect the wallet of one of the three owners"
          who="one of the owners"
          onChoice={async (c) => setOwners(await connectOwners(c, deploymentFor))}
        />
      );
    }
    const parsed = parseOwnerLink(hash);
    if (parsed && "problem" in parsed) return <Problem>{parsed.problem}</Problem>;
    return (
      <OwnersPage
        chain={owners}
        request={parsed?.request}
        base={window.location.origin + window.location.pathname}
        // In the address bar, so that loading the page again loses nothing.
        onRequest={(r) => (window.location.hash = r ? ownerLink("", r) : "#owners")}
        onLeave={() => setOwners(undefined)}
      />
    );
  }

  function approve() {
    if (!approval) {
      return (
        <Connect
          title="Connect your own wallet"
          who="investor, KYC officer or agent"
          onChoice={async (c) => setApproval(await connectApproval(c, deploymentFor))}
        />
      );
    }
    const parsed = parseRequest(hash);
    if (parsed && "problem" in parsed) return <Problem>{parsed.problem}</Problem>;
    return (
      <ApprovePage
        chain={approval}
        request={parsed?.request}
        base={window.location.origin + window.location.pathname}
        // In the address bar, so that loading the page again loses nothing.
        onRequest={(r) => (window.location.hash = requestLink("", r))}
      />
    );
  }
}
