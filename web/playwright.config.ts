import { defineConfig, devices } from "@playwright/test";

const port = 3210;
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 20_000 },
  workers: 2, // more copies of Chrome starting at once can hang
  fullyParallel: true,
  reporter: "list",
  use: { baseURL: `http://localhost:${port}`, channel: "chrome", trace: "retain-on-failure" },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"], channel: "chrome" } },
    { name: "desktop", use: { viewport: { width: 1280, height: 850 } } },
  ],
  webServer: {
    command: "./scripts/local.sh --production",
    env: { PORT: String(port), RPC_PORT: "8555" },
    url: `http://localhost:${port}/api/prices`,
    timeout: 120_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 3_000 },
  },
});
