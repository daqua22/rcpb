// Copyright 2026 Daniil Kozar. SPDX-License-Identifier: Apache-2.0
import { copyFile, mkdir, rename } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = fileURLToPath(new URL("../", import.meta.url));
for (const name of ["LICENSE", "NOTICE"])
  await copyFile(
    path.join(root, name),
    path.join(root, "packages/rcpb-ts", name),
  );
await mkdir(path.join(root, "packages/rcpb-ts/LICENSES"), { recursive: true });
for (const name of ["CC-BY-4.0.txt", "CC0-1.0.txt"])
  await copyFile(
    path.join(root, "LICENSES", name),
    path.join(root, "packages/rcpb-ts/LICENSES", name),
  );
await mkdir(path.join(root, "artifacts"), { recursive: true });
const command = process.platform === "win32" ? "npm.cmd" : "npm";
const result = spawnSync(
  command,
  [
    "pack",
    "--workspace",
    "@rcpb/codec",
    "--ignore-scripts",
    "--json",
    "--pack-destination",
    path.join(root, "artifacts"),
  ],
  { cwd: root, encoding: "utf8", shell: process.platform === "win32" },
);
if (result.status !== 0)
  throw new Error(result.stderr || "SDK packaging failed");
const [pack] = JSON.parse(result.stdout);
await rename(
  path.join(root, "artifacts", pack.filename),
  path.join(root, "artifacts/rcpb-codec.tgz"),
);
console.log(`Prepared TypeScript SDK archive (${pack.entryCount} files)`);
