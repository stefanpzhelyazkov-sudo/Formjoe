import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

const alias = {
  "@domain": path.resolve(__dirname, "./backend/_shared/domain"),
  "@": path.resolve(__dirname, "./src"),
};

export default defineConfig({
  plugins: [react()],
  resolve: { alias },
  test: {
    globals: true,
    projects: [
      {
        // UI tests (Lovable template): browser-like environment with the template's setup file.
        extends: true,
        test: { name: "ui", environment: "jsdom", setupFiles: ["./src/test/setup.ts"], include: ["src/**/*.{test,spec}.{ts,tsx}"] },
      },
      {
        // FormJoe domain: pricing, flow, catalog patches, documents. Pure Node.
        extends: true,
        test: { name: "domain", environment: "node", include: ["backend/**/*.test.ts"] },
      },
    ],
  },
});
