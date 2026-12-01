import { resolve } from "node:path";
import { defineConfig, type Project } from "@playwright/test";

if (process.platform === "linux") process.env.FONTCONFIG_FILE = resolve("e2e/assets/fonts.conf");

const projects: Project[] = [];
for (const browserName of ["chromium", "firefox", "webkit"] as const) {
  for (const [width, height] of [[1920, 1080], [1366, 768], [2560, 1440], [390, 844]]) {
    projects.push({
      name: `${browserName}-${width}`,
      // Reference renders use Chromium. Functional and geometric checks run on all engines.
      testIgnore: browserName === "chromium" ? "**/online/**" : ["**/online/**", "**/visual.spec.ts"],
      use: {
        browserName, viewport: { width, height }, deviceScaleFactor: 1,
        hasTouch: width === 390, isMobile: width === 390 && browserName !== "firefox",
      },
    });
  }
}

const reportDir = process.env.QA_REPORT_DIR ?? "playwright-report";

export default defineConfig({
  testDir: "./e2e", projects, fullyParallel: true, forbidOnly: !!process.env.CI,
  retries: 0, workers: 2, timeout: 45_000, expect: { timeout: 5_000, toHaveScreenshot: { animations: "disabled", caret: "hide", maxDiffPixelRatio: 0.002 } },
  outputDir: "test-results", updateSnapshots: "none",
  snapshotPathTemplate: "{testDir}/baselines/{projectName}/{arg}{ext}",
  reporter: [["list"], ["html", { open: "never", outputFolder: reportDir }], ["json", { outputFile: reportDir + "/results.json" }]],
  use: {
    baseURL: "http://127.0.0.1:4175", locale: "ru-RU", timezoneId: "UTC", colorScheme: "dark",
    serviceWorkers: "block", actionTimeout: 8_000, navigationTimeout: 15_000,
    trace: "retain-on-failure", screenshot: "only-on-failure", video: "retain-on-failure",
  },
  webServer: {
    command: "npm run qa:serve", url: "http://127.0.0.1:4175",
    timeout: 120_000, reuseExistingServer: false, env: { QA_ONLINE: "0" },
  },
});
