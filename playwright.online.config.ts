import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e/online", workers: 1, timeout: 180_000, retries: 0,
  outputDir: "test-results/online", reporter: "list",
  use: { baseURL: "http://127.0.0.1:4175", headless: true, serviceWorkers: "block", actionTimeout: 10_000 },
  webServer: process.env.QA_ONLINE === "1" ? {
    command: "npm run qa:serve", url: "http://127.0.0.1:4175", timeout: 120_000, reuseExistingServer: false,
  } : undefined,
});
