import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { showTabIcon } from "@rwa-vault/ui";
import "@rwa-vault/ui/styles.css";
import "./registry.css";
import { App } from "./App.js";
import { CHAIN_ID, RPC_URL, deploymentFor } from "./network.js";
import { readRegistry, registryClient } from "./registry.js";

const deployment = RPC_URL ? deploymentFor(CHAIN_ID) : undefined;
const client = registryClient(RPC_URL ?? "");

showTabIcon();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={new QueryClient()}>
      <App deployment={deployment} read={() => readRegistry(client, deployment!)} />
    </QueryClientProvider>
  </StrictMode>,
);
