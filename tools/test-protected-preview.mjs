// Copyright 2026 Daniil Kozar. SPDX-License-Identifier: Apache-2.0
// Run through `vercel env run`: credentials stay in process memory, never arguments.
import { spawn } from "node:child_process";
const token = process.env.VERCEL_OIDC_TOKEN;
if (!token || !process.env.RCPB_BASE_URL)
  throw new Error(
    "Select an exact RCPB preview URL and run through vercel env run.",
  );
const url = new URL(process.env.RCPB_BASE_URL);
if (
  url.protocol !== "https:" ||
  !url.hostname.startsWith("rcpb-") ||
  !url.hostname.endsWith("-dans-projects-edd465ae.vercel.app")
)
  throw new Error(
    "Expected an exact RCPB preview in the authorized Vercel team.",
  );
const child = spawn(
  process.platform === "win32" ? "npm.cmd" : "npm",
  ["run", "test:browser", ...process.argv.slice(2)],
  {
    env: { ...process.env, DEBUG: "", PWDEBUG: "" },
    stdio: ["ignore", "pipe", "pipe"],
    shell: process.platform === "win32",
  },
);
// Buffer output until exit so a credential cannot straddle stream chunks.
const output = [];
for (const stream of [child.stdout, child.stderr])
  stream.on("data", (chunk) => output.push(chunk));
child.on("close", (code) => {
  process.stdout.write(
    Buffer.concat(output).toString().split(token).join("[redacted]"),
  );
  process.exitCode = code ?? 1;
});
child.on("error", () => {
  console.error("Could not start browser tests.");
  process.exitCode = 1;
});
