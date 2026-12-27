/// <reference types="vitest" />
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

// The page bundles contracts/deployments/<chainid>.json, so the dev server may read the repo.
export default defineConfig({
  plugins: [
    react(),
    {
      name: "watch-deployments",
      // Outside the app's folder, so without this a new file is not seen until a restart.
      configureServer: (server) => {
        server.watcher.add(fileURLToPath(new URL("../../contracts/deployments", import.meta.url)));
      },
    },
  ],
  server: { port: 5174, strictPort: true, fs: { allow: [repoRoot] } },
  build: { outDir: "dist/web", target: "es2022" },
  test: { environment: "jsdom", include: ["src/**/*.test.{ts,tsx}"] },
});
