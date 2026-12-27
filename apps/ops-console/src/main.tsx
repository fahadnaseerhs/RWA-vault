import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { showTabIcon } from "@rwa-vault/ui";
import "@rwa-vault/ui/styles.css";
import "./console.css";
import { App } from "./ui/App.js";

showTabIcon();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
