// Copyright 2026 Daniil Kozar. SPDX-License-Identifier: Apache-2.0
import { MAX_IMAGE_DIMENSION, MAX_IMAGE_PIXELS } from "./browser-limits";
// Read dimensions before a browser image decoder allocates pixels. Never render SVG.
export function imageDimensions(
  bytes: Uint8Array,
  mime: string,
): { width: number; height: number } {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let width = 0,
    height = 0;
  if (
    mime === "image/png" &&
    bytes.length >= 24 &&
    v.getUint32(0) === 0x89504e47 &&
    v.getUint32(4) === 0x0d0a1a0a &&
    v.getUint32(12) === 0x49484452
  ) {
    width = v.getUint32(16);
    height = v.getUint32(20);
    for (let p = 8; p + 12 <= bytes.length;) {
      const length = v.getUint32(p);
      if (length > bytes.length - p - 12)
        throw new Error("Malformed image chunk.");
      if (v.getUint32(p + 4) === 0x6163544c)
        throw new Error("Animated PNG preview is disabled.");
      p += length + 12;
    }
  } else if (
    mime === "image/jpeg" &&
    bytes.length >= 4 &&
    v.getUint16(0) === 0xffd8
  ) {
    let p = 2;
    while (p + 4 <= bytes.length) {
      if (bytes[p++] !== 255) break;
      while (bytes[p] === 255) p++;
      const marker = bytes[p++];
      if (marker === 0xd9 || marker === 0xda) break;
      if (
        marker === 0x01 ||
        (marker !== undefined && marker >= 0xd0 && marker <= 0xd7)
      )
        continue;
      const n = v.getUint16(p);
      if (n < 2 || p + n > bytes.length) break;
      if (
        marker !== undefined &&
        [
          0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd,
          0xce, 0xcf,
        ].includes(marker) &&
        n >= 7
      ) {
        height = v.getUint16(p + 3);
        width = v.getUint16(p + 5);
        break;
      }
      p += n;
    }
  } else if (
    mime === "image/webp" &&
    bytes.length >= 30 &&
    v.getUint32(0) === 0x52494646 &&
    v.getUint32(8) === 0x57454250
  ) {
    const tag = v.getUint32(12);
    if (tag === 0x56503858) {
      if (bytes[20]! & 2) throw new Error("Animated WebP preview is disabled.");
      width = 1 + bytes[24]! + (bytes[25]! << 8) + (bytes[26]! << 16);
      height = 1 + bytes[27]! + (bytes[28]! << 8) + (bytes[29]! << 16);
    } else if (
      tag === 0x56503820 &&
      v.getUint32(16, true) >= 10 &&
      bytes[23] === 0x9d &&
      bytes[24] === 0x01 &&
      bytes[25] === 0x2a
    ) {
      width = v.getUint16(26, true) & 0x3fff;
      height = v.getUint16(28, true) & 0x3fff;
    } else if (tag === 0x5650384c && bytes[20] === 0x2f) {
      const n = v.getUint32(21, true);
      width = (n & 0x3fff) + 1;
      height = ((n >>> 14) & 0x3fff) + 1;
    }
  }
  if (!width || !height)
    throw new Error("Image dimensions could not be safely inspected.");
  if (
    width > MAX_IMAGE_DIMENSION ||
    height > MAX_IMAGE_DIMENSION ||
    width * height > MAX_IMAGE_PIXELS
  )
    throw new Error(
      "Image exceeds the preview limit of 16 million pixels or 8192 pixels per side.",
    );
  return { width, height };
}
