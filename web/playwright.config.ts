import { defineConfig } from "@playwright/test"
import { existsSync } from "node:fs"
const baseURL = "http://127.0.0.1:15174"
export default defineConfig({
  testDir: "e2e",
  timeout: 90000,
  expect: { timeout: 15000 },
  use: {
    baseURL,
    launchOptions: {
      executablePath:
        process.env.CHROMIUM_PATH || (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
    },
  },
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 15174 --strictPort",
    url: baseURL,
    reuseExistingServer: false,
  },
})
