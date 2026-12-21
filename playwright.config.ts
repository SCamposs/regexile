import { defineConfig } from "@playwright/test";
import { randomBytes } from "node:crypto";

const baseURL = "http://127.0.0.1:37841";
// Share a disposable identity only with this test process and its children.
process.env.REGEXILE_TEST_KEY ??= randomBytes(32).toString("hex");
process.env.REGEXILE_OTHER_KEY ??= randomBytes(32).toString("hex");
process.env.REGEXILE_READ_KEY ??= randomBytes(32).toString("hex");
process.env.REGEXILE_E2E_ID ??= randomBytes(16).toString("hex");
if (!/^[a-f0-9]{32}$/.test(process.env.REGEXILE_E2E_ID)) throw new Error("Invalid disposable database identifier.");
process.env.REGEXILE_DB_URL = "file:.local/e2e-" + process.env.REGEXILE_E2E_ID + ".db";
process.env.REGEXILE_DB_AUTH_TOKEN = "";
process.env.REGEXILE_USERS = JSON.stringify([
  { userId: "playwright", canWrite: true, token: process.env.REGEXILE_TEST_KEY },
  { userId: "playwright", canWrite: false, token: process.env.REGEXILE_READ_KEY },
  { userId: "secondary", canWrite: false, token: process.env.REGEXILE_OTHER_KEY },
]);

export default defineConfig({
  testDir: "./tests/e2e",
  workers: 1,
  timeout: 90_000,
  use: { baseURL, headless: true, reducedMotion: "reduce", locale: "en-US", actionTimeout:10000 },
  webServer: {
    command: "node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 37841",
    url: baseURL + "/maps",
    reuseExistingServer: false,
    env: { NEXT_TELEMETRY_DISABLED: "1", REGEXILE_ORIGIN: baseURL, REGEXILE_ENABLE_BUILDS_WORKSPACE: "1" },
  },
});
