// Build-time repository resources. Never reads browser-user files or runtime secrets.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { readRCPB, inspectRCPB, calculateNutrition } from "@rcpb/codec";
declare const __RCPB_REPO_ROOT__: string;
export const REPO_ROOT = __RCPB_REPO_ROOT__;
export const GITHUB = "https://github.com/daqua22/rcpb";
export function repositoryBytes(relative: string): Uint8Array {
  return new Uint8Array(readFileSync(path.join(REPO_ROOT, relative)));
}
export const exampleSlugs = readdirSync(path.join(REPO_ROOT, "examples"))
  .filter((name) => name.endsWith(".rcpb"))
  .map((name) => name.slice(0, -5));
export function exampleData(slug: string) {
  if (!exampleSlugs.includes(slug)) throw new Error("Unknown bundled example");
  const bytes = repositoryBytes(`examples/${slug}.rcpb`);
  const recipe = readRCPB(bytes);
  return {
    slug,
    recipe,
    bytes,
    info: inspectRCPB(bytes),
    nutrition: calculateNutrition(recipe),
  };
}
export const documentDownloads = [
  ["SPEC.md", "SPEC.md"],
  ["LICENSE", "LICENSE"],
  ["NOTICE", "NOTICE"],
  ["CC-BY-4.0.txt", "LICENSES/CC-BY-4.0.txt"],
  ["CC0-1.0.txt", "LICENSES/CC0-1.0.txt"],
  ["GOVERNANCE.md", "GOVERNANCE.md"],
  ["CONTRIBUTING.md", "CONTRIBUTING.md"],
  ["SECURITY.md", "SECURITY.md"],
  ["examples/README.md", "examples/README.md"],
  ["golden/SHA256SUMS", "tests/golden/SHA256SUMS"],
  ...exampleSlugs.map((slug) => [
    `examples/${slug}.rcpb`,
    `examples/${slug}.rcpb`,
  ]),
  ...["minimal", "exact-quantity", "future-optional"].flatMap((name) => [
    [`golden/${name}.rcpb`, `tests/golden/${name}.rcpb`],
    [`golden/${name}.hex`, `tests/golden/${name}.hex`],
  ]),
  ["rcpb-codec.tgz", "artifacts/rcpb-codec.tgz"],
] as const;
