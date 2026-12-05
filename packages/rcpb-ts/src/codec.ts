// Copyright 2026 Daniil Kozar. SPDX-License-Identifier: Apache-2.0
import { CompatibilityError, LimitError, requireValid } from "./errors.js";
import { resolveLimits, type Limits } from "./limits.js";
import {
  createRecipe,
  emptyRecordState,
  type Preserved,
  type Recipe,
  type RecordState,
  type UnknownField,
} from "./model.js";
import { decimalParts, formatAtExponent } from "./numbers.js";
import {
  getSchema,
  listSchema,
  REQUIRED,
  SECTIONS,
  type DataRecord,
  type Schema,
} from "./schema.js";
import { decodeText, encodeText } from "./text.js";
import { fourCC, validateRecipe } from "./validation.js";

export interface SectionInfo {
  code: string;
  version: number;
  required: boolean;
  offset: number;
  payloadLength: number;
  checksum: number;
}
export interface FileInfo {
  major: number;
  minor: number;
  fileLength: number;
  sections: SectionInfo[];
  checksumsValid: true;
}
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, value) => {
  let c = value;
  for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
class Cursor {
  position = 0;
  readonly view: DataView;
  constructor(readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  get remaining(): number {
    return this.bytes.length - this.position;
  }
  take(size: number): Uint8Array {
    requireValid(
      Number.isSafeInteger(size) && size >= 0 && size <= this.remaining,
      "Truncated or invalid byte length",
    );
    const out = this.bytes.subarray(this.position, this.position + size);
    this.position += size;
    return out;
  }
  u8(): number {
    return this.take(1)[0]!;
  }
  u16(): number {
    this.take(2);
    return this.view.getUint16(this.position - 2, true);
  }
  u32(): number {
    this.take(4);
    return this.view.getUint32(this.position - 4, true);
  }
  u64(): bigint {
    this.take(8);
    return this.view.getBigUint64(this.position - 8, true);
  }
  count(limit: number, minimum: number): number {
    const count = this.u32();
    if (count > limit)
      throw new LimitError("Field or list count limit exceeded");
    requireValid(
      count <= Math.floor(this.remaining / minimum),
      "Count exceeds remaining bytes",
    );
    return count;
  }
  end(): void {
    requireValid(
      this.remaining === 0,
      "Trailing bytes in record, list or file",
    );
  }
}
class Builder {
  private parts: Uint8Array[] = [];
  length = 0;
  constructor(readonly maximum: number) {}
  add(part: Uint8Array): void {
    if (this.length + part.length > this.maximum)
      throw new LimitError("Encoded payload exceeds size limit");
    this.parts.push(part);
    this.length += part.length;
  }
  u8(n: number): void {
    this.add(Uint8Array.of(n));
  }
  u16(n: number): void {
    const a = new Uint8Array(2);
    new DataView(a.buffer).setUint16(0, n, true);
    this.add(a);
  }
  u32(n: number): void {
    requireValid(
      Number.isInteger(n) && n >= 0 && n <= 0xffffffff,
      "u32 overflow",
    );
    const a = new Uint8Array(4);
    new DataView(a.buffer).setUint32(0, n, true);
    this.add(a);
  }
  u64(n: bigint): void {
    const a = new Uint8Array(8);
    new DataView(a.buffer).setBigUint64(0, n, true);
    this.add(a);
  }
  finish(): Uint8Array {
    const out = new Uint8Array(this.length);
    let at = 0;
    for (const part of this.parts) {
      out.set(part, at);
      at += part.length;
    }
    return out;
  }
}
class Budget {
  files = 0;
  bytes = 0;
  images = 0;
  constructor(readonly limits: Limits) {}
  file(size: number, depth: number): void {
    if (size > this.limits.maxFileBytes)
      throw new LimitError("File size limit exceeded");
    if (depth > this.limits.maxEmbedDepth)
      throw new LimitError("Embedded recipe depth exceeded");
    if (
      ++this.files > this.limits.maxRecipes ||
      (this.bytes += size) > this.limits.maxTotalBytes
    )
      throw new LimitError("Aggregate recipe count or byte limit exceeded");
  }
}
interface RawSection {
  info: SectionInfo;
  payload: Uint8Array;
}
function envelope(
  data: Uint8Array,
  limits: Limits,
): { minor: number; sections: RawSection[] } {
  requireValid(data instanceof Uint8Array, "RCPB input must be Uint8Array");
  if (data.length > limits.maxFileBytes)
    throw new LimitError("File size limit exceeded");
  requireValid(data.length >= 40, "Truncated RCPB header");
  const c = new Cursor(data);
  requireValid(
    String.fromCharCode(...c.take(4)) === "RCPB",
    "Invalid RCPB magic",
  );
  const major = c.u8(),
    minor = c.u8(),
    headerLength = c.u16(),
    size = c.u64(),
    count = c.u32(),
    flags = c.u32(),
    reserved = c.u64(),
    bodyCrc = c.u32(),
    headerCrc = c.u32();
  requireValid(headerLength === 40, "Invalid header length");
  requireValid(
    crc32(data.subarray(0, 36)) === headerCrc,
    "Header checksum mismatch",
  );
  if (major !== 1)
    throw new CompatibilityError(`Unsupported RCPB major version ${major}`);
  requireValid(
    flags === 0 && reserved === 0n,
    "Reserved header fields are set",
  );
  requireValid(
    size === BigInt(data.length),
    "Declared file length does not match input",
  );
  if (count > limits.maxSections)
    throw new LimitError("Section count limit exceeded");
  requireValid(count >= 4, "Missing required sections");
  requireValid(
    count <= Math.floor(c.remaining / 24),
    "Section count exceeds file length",
  );
  requireValid(crc32(data.subarray(40)) === bodyCrc, "Body checksum mismatch");
  const seen = new Set<string>(),
    sections: RawSection[] = [];
  for (let i = 0; i < count; i++) {
    const offset = c.position,
      code = String.fromCharCode(...c.take(4)),
      version = c.u16(),
      sf = c.u16(),
      length = c.u64(),
      checksum = c.u32(),
      sr = c.u32();
    fourCC(code);
    requireValid(!seen.has(code), "Duplicate section");
    seen.add(code);
    requireValid(
      (sf & ~1) === 0 && sr === 0,
      "Reserved section fields are set",
    );
    if (length > BigInt(limits.maxSectionBytes))
      throw new LimitError("Section payload limit exceeded");
    requireValid(length <= BigInt(c.remaining), "Truncated section payload");
    const payload = c.take(Number(length));
    requireValid(crc32(payload) === checksum, `${code} checksum mismatch`);
    requireValid(
      !REQUIRED.has(code) || sf === 1,
      "Core section must be marked required",
    );
    sections.push({
      info: {
        code,
        version,
        required: sf === 1,
        offset,
        payloadLength: Number(length),
        checksum,
      },
      payload,
    });
  }
  c.end();
  requireValid(
    [...REQUIRED].every((code) => seen.has(code)),
    "Missing required sections",
  );
  return { minor, sections };
}
function decodeRecord(
  data: Uint8Array,
  schema: Schema,
  budget: Budget,
  depth = 0,
): DataRecord {
  const l = budget.limits;
  if (depth > l.maxRecordDepth)
    throw new LimitError("Record nesting depth exceeded");
  const c = new Cursor(data),
    count = c.count(l.maxFields, 8),
    known = new Map(schema.fields.map((f) => [f.id, f])),
    seen = new Set<number>(),
    out = schema.defaults(),
    wire = emptyRecordState();
  for (let i = 0; i < count; i++) {
    const id = c.u16(),
      kind = c.u8(),
      flags = c.u8(),
      length = c.u32();
    requireValid(id > 0 && !seen.has(id), "Zero or duplicate field ID");
    seen.add(id);
    requireValid((flags & ~1) === 0, "Reserved field flags are set");
    const bytes = c.take(length),
      field = known.get(id);
    if (!field) {
      if (flags & 1)
        throw new CompatibilityError(`Unknown required field ${id}`);
      wire.unknown_fields.push({
        id,
        kind,
        flags,
        payload: Uint8Array.from(bytes),
      });
      continue;
    }
    requireValid(kind === field.kind, `Wrong field kind for ${field.name}`);
    if (flags) wire.field_flags[id] = flags;
    if (kind === 1) out[field.name] = decodeText(bytes, l.maxTextBytes);
    else if (kind === 2) {
      requireValid(length === 8, "Unsigned field must have 8 bytes");
      out[field.name] = new DataView(
        bytes.buffer,
        bytes.byteOffset,
        8,
      ).getBigUint64(0, true);
    } else if (kind === 3) {
      requireValid(length === 9, "Decimal field must have 9 bytes");
      const v = new DataView(bytes.buffer, bytes.byteOffset, 9),
        coefficient = v.getBigInt64(0, true),
        scale = v.getUint8(8);
      requireValid(
        scale <= 9 && (scale === 0 || coefficient % 10n !== 0n),
        "Invalid or noncanonical decimal",
      );
      out[field.name] = formatAtExponent(coefficient, -scale);
    } else if (kind === 4) {
      requireValid(
        length === 1 && (bytes[0] === 0 || bytes[0] === 1),
        "Invalid boolean",
      );
      out[field.name] = bytes[0] === 1;
    } else if (kind === 8) {
      if (schema.name === "Media" && field.name === "data") {
        if (length > l.maxImageBytes)
          throw new LimitError("Embedded image limit exceeded");
        budget.images += length;
        if (budget.images > l.maxTotalImageBytes)
          throw new LimitError("Aggregate image limit exceeded");
      }
      out[field.name] = Uint8Array.from(bytes);
    } else if (kind === 5)
      out[field.name] = decodeRecord(
        bytes,
        getSchema(field.child!),
        budget,
        depth + 1,
      );
    else if (kind === 6 || kind === 7) {
      const list = new Cursor(bytes),
        n = list.count(l.maxItems, kind === 6 ? 4 : 8),
        items: unknown[] = [];
      for (let j = 0; j < n; j++) {
        const item = list.take(list.u32());
        items.push(
          kind === 6
            ? decodeText(item, l.maxTextBytes)
            : decodeRecord(item, getSchema(field.child!), budget, depth + 1),
        );
      }
      list.end();
      out[field.name] = items;
    }
  }
  c.end();
  for (const field of schema.fields)
    requireValid(
      !field.required || seen.has(field.id),
      `Missing required field ${field.name}`,
    );
  out.wire = wire;
  return out;
}
function decodeFile(data: Uint8Array, budget: Budget, depth: number): Recipe {
  budget.file(data.length, depth);
  const parsed = envelope(data, budget.limits),
    recipe = createRecipe({
      name: "",
      id: "decoding",
      format_minor: parsed.minor,
    });
  for (const { info, payload } of parsed.sections) {
    const section = SECTIONS.find((s) => s.code === info.code);
    if (!section || info.version !== 1) {
      if (info.required)
        throw new CompatibilityError(
          `Unsupported required section ${info.code} schema ${info.version}`,
        );
      recipe.unknown_sections.push({
        code: info.code,
        version: info.version,
        required: false,
        payload: Uint8Array.from(payload),
      });
      continue;
    }
    if (info.required && !REQUIRED.has(info.code))
      recipe.required_sections.push(info.code);
    const decoded = decodeRecord(
      payload,
      section.direct ? getSchema(section.child) : listSchema(section.child),
      budget,
    );
    const wire = decoded.wire as RecordState;
    delete decoded.wire;
    recipe.section_records[info.code] = wire;
    if (info.code === "META" || info.code === "YILD")
      Object.assign(recipe, decoded);
    else if (info.code === "PROF")
      Object.assign(recipe, { professional: decoded });
    else if (info.code === "SUBR") {
      recipe.subrecipes = (decoded.items as DataRecord[]).map((item) => {
        const child = decodeFile(item.data as Uint8Array, budget, depth + 1);
        child.embedding_wire = item.wire as RecordState;
        return child;
      });
    } else (recipe as unknown as DataRecord)[section.attribute] = decoded.items;
  }
  return recipe;
}
function encodeRecord(
  record: DataRecord,
  schema: Schema,
  limits: Limits,
  depth = 0,
): Uint8Array {
  if (depth > limits.maxRecordDepth)
    throw new LimitError("Record nesting depth exceeded");
  const state = (record as Preserved).wire;
  const fields: Array<UnknownField> = [];
  for (const field of schema.fields) {
    const value = record[field.name];
    if (value === null || value === undefined) continue;
    let bytes: Uint8Array;
    if (field.kind === 1) bytes = encodeText(value, limits.maxTextBytes);
    else if (field.kind === 2) {
      const b = new Builder(8);
      b.u64(value as bigint);
      bytes = b.finish();
    } else if (field.kind === 3) {
      const d = decimalParts(value as string);
      bytes = new Uint8Array(9);
      const view = new DataView(bytes.buffer);
      view.setBigInt64(0, d.coefficient, true);
      view.setUint8(8, d.scale);
    } else if (field.kind === 4) bytes = Uint8Array.of(value ? 1 : 0);
    else if (field.kind === 8) bytes = value as Uint8Array;
    else if (field.kind === 5)
      bytes = encodeRecord(
        value as DataRecord,
        getSchema(field.child!),
        limits,
        depth + 1,
      );
    else {
      const items = value as unknown[];
      const b = new Builder(limits.maxSectionBytes);
      b.u32(items.length);
      for (const item of items) {
        const encoded =
          field.kind === 6
            ? encodeText(item, limits.maxTextBytes)
            : encodeRecord(
                item as DataRecord,
                getSchema(field.child!),
                limits,
                depth + 1,
              );
        b.u32(encoded.length);
        b.add(encoded);
      }
      bytes = b.finish();
    }
    fields.push({
      id: field.id,
      kind: field.kind,
      flags: state?.field_flags[field.id] ?? 0,
      payload: bytes,
    });
  }
  if (state) fields.push(...state.unknown_fields);
  fields.sort((a, b) => a.id - b.id);
  if (fields.length > limits.maxFields)
    throw new LimitError("Field count limit exceeded");
  const b = new Builder(limits.maxSectionBytes);
  b.u32(fields.length);
  for (const field of fields) {
    b.u16(field.id);
    b.u8(field.kind);
    b.u8(field.flags);
    b.u32(field.payload.length);
    b.add(field.payload);
  }
  return b.finish();
}
function sectionBytes(
  code: string,
  version: number,
  required: boolean,
  payload: Uint8Array,
  limits: Limits,
): Uint8Array {
  if (payload.length > limits.maxSectionBytes)
    throw new LimitError("Section payload limit exceeded");
  const b = new Builder(limits.maxSectionBytes + 24);
  b.add(encodeText(code, 4));
  b.u16(version);
  b.u16(required ? 1 : 0);
  b.u64(BigInt(payload.length));
  b.u32(crc32(payload));
  b.u32(0);
  b.add(payload);
  return b.finish();
}
function encodeFile(recipe: Recipe, budget: Budget, depth: number): Uint8Array {
  const l = budget.limits,
    body = new Builder(Math.max(0, l.maxFileBytes - 40)),
    codes = new Set<string>();
  for (const section of SECTIONS) {
    let data: DataRecord;
    const state = recipe.section_records[section.code],
      preserved = Boolean(
        state &&
        (state.unknown_fields.length || Object.keys(state.field_flags).length),
      );
    if (section.code === "META" || section.code === "YILD")
      data = { ...recipe, wire: state };
    else if (section.code === "PROF") {
      if (recipe.professional === null) continue;
      data = {
        ...recipe.professional,
        wire: state ?? recipe.professional.wire,
      };
    } else {
      let items = (recipe as unknown as DataRecord)[
        section.attribute
      ] as unknown[];
      if (
        !items.length &&
        !REQUIRED.has(section.code) &&
        !recipe.required_sections.includes(section.code) &&
        !preserved
      )
        continue;
      if (section.code === "SUBR")
        items = recipe.subrecipes.map((child) => ({
          data: encodeFile(child, budget, depth + 1),
          wire: child.embedding_wire,
        }));
      data = { items, wire: state };
    }
    const payload = encodeRecord(
      data,
      section.direct ? getSchema(section.child) : listSchema(section.child),
      l,
    );
    codes.add(section.code);
    body.add(
      sectionBytes(
        section.code,
        1,
        REQUIRED.has(section.code) ||
          recipe.required_sections.includes(section.code),
        payload,
        l,
      ),
    );
  }
  for (const section of recipe.unknown_sections) {
    requireValid(!codes.has(section.code), "Duplicate section");
    codes.add(section.code);
    body.add(
      sectionBytes(section.code, section.version, false, section.payload, l),
    );
  }
  if (codes.size > l.maxSections)
    throw new LimitError("Section count limit exceeded");
  budget.file(body.length + 40, depth);
  const bytes = body.finish(),
    header = new Builder(40);
  header.add(Uint8Array.of(82, 67, 80, 66, 1, recipe.format_minor));
  header.u16(40);
  header.u64(BigInt(bytes.length + 40));
  header.u32(codes.size);
  header.u32(0);
  header.u64(0n);
  header.u32(crc32(bytes));
  const prefix = header.finish();
  header.u32(crc32(prefix));
  const result = new Builder(l.maxFileBytes);
  result.add(header.finish());
  result.add(bytes);
  return result.finish();
}
export function readRCPB(
  data: Uint8Array,
  overrides: Partial<Limits> = {},
): Recipe {
  const limits = resolveLimits(overrides);
  requireValid(data instanceof Uint8Array, "RCPB input must be Uint8Array");
  const recipe = decodeFile(data, new Budget(limits), 0);
  validateRecipe(recipe, limits);
  return recipe;
}
export function writeRCPB(
  recipe: Recipe,
  overrides: Partial<Limits> = {},
): Uint8Array {
  const limits = resolveLimits(overrides);
  validateRecipe(recipe, limits);
  const result = encodeFile(recipe, new Budget(limits), 0);
  readRCPB(result, limits);
  return result;
}
export function inspectRCPB(
  data: Uint8Array,
  overrides: Partial<Limits> = {},
): FileInfo {
  const limits = resolveLimits(overrides);
  readRCPB(data, limits);
  const parsed = envelope(data, limits);
  return {
    major: 1,
    minor: parsed.minor,
    fileLength: data.length,
    sections: parsed.sections.map((s) => s.info),
    checksumsValid: true,
  };
}
