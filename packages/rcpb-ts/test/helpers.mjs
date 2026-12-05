// Copyright 2026 Daniil Kozar. SPDX-License-Identifier: Apache-2.0
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import path from "node:path";
export const root = fileURLToPath(new URL("../../../", import.meta.url));
export const fixture = (name) =>
  new Uint8Array(readFileSync(path.join(root, "tests/golden", name + ".rcpb")));
export const example = (name) =>
  new Uint8Array(readFileSync(path.join(root, "examples", name + ".rcpb")));
const candidates = [
  process.env.RCPB_PYTHON,
  path.join(root, ".venv312/bin/python"),
  path.join(root, ".venv/bin/python"),
  process.platform === "win32" ? "python" : "python3",
].filter(Boolean);
const python = candidates.find((p) => !p.includes(path.sep) || existsSync(p));
export function pythonBridge(...args) {
  const r = spawnSync(python, [path.join(root, "tools/interop.py"), ...args], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, PYTHONUTF8: "1" },
  });
  if (r.status !== 0)
    throw new Error(r.stderr || r.error?.message || "Python interop failed");
  return r.stdout.trim();
}
export function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
export function u32(n) {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, n, true);
  return out;
}
export function field(id, kind, payload, flags = 0) {
  const h = new Uint8Array(8),
    v = new DataView(h.buffer);
  v.setUint16(0, id, true);
  v.setUint8(2, kind);
  v.setUint8(3, flags);
  v.setUint32(4, payload.length, true);
  return concat(h, payload);
}
export function record(...fields) {
  return concat(u32(fields.length), ...fields);
}
export function records(...items) {
  return concat(
    u32(items.length),
    ...items.flatMap((item) => [u32(item.length), item]),
  );
}
export function parts(data) {
  let at = 40;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength),
    out = [];
  for (let i = 0; i < view.getUint32(16, true); i++) {
    const size = Number(view.getBigUint64(at + 8, true));
    out.push({
      code: new TextDecoder().decode(data.subarray(at, at + 4)),
      version: view.getUint16(at + 4, true),
      required: view.getUint16(at + 6, true) === 1,
      payload: data.subarray(at + 24, at + 24 + size),
    });
    at += 24 + size;
  }
  return out;
}
// Independent CRC construction for hostile records. No codec writer is used here.
export function crc(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) {
    c ^= b;
    for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}
export function frame(sections, { major = 1, minor = 0 } = {}) {
  const body = concat(
    ...sections.map((s) => {
      const h = new Uint8Array(24),
        v = new DataView(h.buffer);
      h.set(new TextEncoder().encode(s.code));
      v.setUint16(4, s.version ?? 1, true);
      v.setUint16(6, s.required ? 1 : 0, true);
      v.setBigUint64(8, BigInt(s.payload.length), true);
      v.setUint32(16, crc(s.payload), true);
      return concat(h, s.payload);
    }),
  );
  const h = new Uint8Array(40),
    v = new DataView(h.buffer);
  h.set([82, 67, 80, 66, major, minor, 40, 0]);
  v.setBigUint64(8, BigInt(body.length + 40), true);
  v.setUint32(16, sections.length, true);
  v.setUint32(32, crc(body), true);
  v.setUint32(36, crc(h.subarray(0, 36)), true);
  return concat(h, body);
}
export function replaceSection(data, code, payload) {
  return frame(
    parts(data).map((s) => (s.code === code ? { ...s, payload } : s)),
    { major: data[4], minor: data[5] },
  );
}
export function addField(data, code, extra) {
  const old = parts(data).find((s) => s.code === code).payload;
  const count = new DataView(
    old.buffer,
    old.byteOffset,
    old.byteLength,
  ).getUint32(0, true);
  return replaceSection(
    data,
    code,
    concat(u32(count + 1), old.subarray(4), extra),
  );
}
