import { defineConfig } from "@playwright/test";

// The simulation's journeys and the separation of the two sources, on a deployed site. Visits
// stay in the browser tab, so nothing is written to the site. The stub only answers the reset
// that the shared specs send before each test. The site never talks to it.
export default defineConfig({
  testDir: ".",
  testMatch: ["live/*.spec.ts", "e2e/desk.spec.ts", "e2e/visit.spec.ts", "e2e/body-map.spec.ts"],
  workers: 2,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  retries: 1, // the network is real. A test that needed it is listed as flaky
  reporter: [["list"], ["json", { outputFile: "test-results/live.json" }]],
  use: {
    viewport: { width: 1440, height: 900 },
    baseURL: process.env.LIVE_URL,
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  webServer: {
    command: "node e2e/fhir-stub.mjs",
    env: { FHIR_STUB_PORT: "4010" },
    url: "http://localhost:4010/__requests",
  },
});
