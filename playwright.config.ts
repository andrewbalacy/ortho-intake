import { defineConfig } from "@playwright/test";

const APP_PORT = 3210;
const FHIR_PORT = 4010;

// Runs against a production build, because the router behaves differently in
// development (no prefetching, unminified errors).
export default defineConfig({
  testDir: "e2e",
  // The tests share one stub FHIR server, so they run one at a time.
  workers: 1,
  use: {
    viewport: { width: 1440, height: 900 }, // desktop, with the patient list beside the record
    baseURL: `http://localhost:${APP_PORT}`,
    // Set only where a browser is preinstalled; otherwise run `npx playwright install chromium`.
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  webServer: [
    {
      command: "node e2e/fhir-stub.mjs",
      env: { FHIR_STUB_PORT: String(FHIR_PORT) },
      url: `http://localhost:${FHIR_PORT}/__requests`,
    },
    {
      command: `npm run build && npm start -- -p ${APP_PORT}`,
      env: {
        FHIR_BASE_URL: `http://localhost:${FHIR_PORT}`,
        FHIR_PATIENT_ID: "",
        FHIR_TIMEOUT_MS: "1500",
      },
      url: `http://localhost:${APP_PORT}/about`,
      timeout: 180_000,
    },
  ],
});
