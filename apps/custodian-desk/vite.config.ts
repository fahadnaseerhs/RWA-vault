/// <reference types="vitest" />
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// There is no dev server: scripts/custodian/desk.mjs serves the built page, and answers no other.
export default defineConfig({
  plugins: [react()],
  build: { outDir: "dist/web", target: "es2022", assetsInlineLimit: 0 },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["src/__tests__/setup.ts"],
  },
});
