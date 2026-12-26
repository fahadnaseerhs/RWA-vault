import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@rwa-vault/ui/styles.css";
import "./console.css";
import { App } from "./ui/App.js";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
