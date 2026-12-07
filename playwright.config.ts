import { defineConfig } from "@playwright/test";
import path from "node:path";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 120000,
  expect: { timeout: 15000 },
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: {
    headless: true,
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
    actionTimeout: 15000,
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  metadata: {
    distFile: path.resolve(import.meta.dirname, "dist/index.html"),
  },
});
