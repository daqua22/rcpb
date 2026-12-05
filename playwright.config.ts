import { defineConfig, devices } from "@playwright/test";
const remote = process.env.RCPB_BASE_URL;
const protectedRun = !!remote && !!process.env.VERCEL_OIDC_TOKEN;
export default defineConfig({
  testDir: "./tests/browser",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 3,
  reporter: protectedRun ? [["list"]] : [["list"], ["html", { open: "never" }]],
  timeout: 30000,
  use: {
    baseURL: remote ?? "http://127.0.0.1:4321",
    trace: protectedRun ? "off" : "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: remote
    ? undefined
    : {
        command:
          "npm run preview -w @rcpb/website -- --port 4321 --ignore-lock",
        url: "http://127.0.0.1:4321",
        reuseExistingServer: !process.env.CI,
        timeout: 30000,
      },
});
