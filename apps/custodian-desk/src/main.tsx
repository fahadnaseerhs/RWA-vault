import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { showTabIcon } from "@rwa-vault/ui";
import "@rwa-vault/ui/styles.css";
import "./desk.css";
import { App } from "./App.js";
import { httpDesk } from "./api.js";

showTabIcon();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App open={httpDesk} />
  </StrictMode>,
);
