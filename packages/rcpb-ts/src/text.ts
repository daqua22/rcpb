// Copyright 2026 Daniil Kozar. SPDX-License-Identifier: Apache-2.0
import { LimitError, ValidationError, requireValid } from "./errors.js";
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
export function encodeText(value: unknown, maxBytes: number): Uint8Array {
  requireValid(typeof value === "string", "Text fields require strings");
  if (value.length > maxBytes)
    throw new LimitError("Text length limit exceeded");
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(++i);
      requireValid(
        next >= 0xdc00 && next <= 0xdfff,
        "Text contains an unpaired surrogate",
      );
    } else
      requireValid(
        !(code >= 0xdc00 && code <= 0xdfff),
        "Text contains an unpaired surrogate",
      );
  }
  const bytes = encoder.encode(value);
  if (bytes.length > maxBytes)
    throw new LimitError("Text length limit exceeded");
  return bytes;
}
export function decodeText(value: Uint8Array, maxBytes: number): string {
  if (value.length > maxBytes)
    throw new LimitError("Text length limit exceeded");
  try {
    return decoder.decode(value);
  } catch {
    throw new ValidationError("Invalid UTF-8");
  }
}
export function nonWhitespace(value: string): boolean {
  return /[^\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/u.test(
    value,
  );
}
