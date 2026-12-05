// Copyright 2026 Daniil Kozar. SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  readRCPB,
  writeRCPB,
  createRecipe,
  createIngredient,
  createStep,
  inspectRCPB,
  RCPBError,
  CompatibilityError,
  ValidationError,
  LimitError,
  crc32,
  normalizeDecimal,
} from "../dist/index.js";
import {
  fixture,
  example,
  parts,
  frame,
  field,
  record,
  records,
  concat,
  u32,
  addField,
  replaceSection,
  pythonBridge,
} from "./helpers.mjs";

for (const name of ["minimal", "exact-quantity", "future-optional"])
  test(`frozen exact golden ${name}`, () => {
    const bytes = fixture(name),
      r = readRCPB(bytes);
    assert.equal(r.id, "golden.tea");
    assert.deepEqual(writeRCPB(r), bytes);
    assert.equal(inspectRCPB(bytes).fileLength, bytes.length);
  });
const examples = [
  "vanilla-latte",
  "espresso",
  "vanilla-syrup",
  "chocolate-chip-cookies",
  "latte-with-subrecipe",
  "milk-nutrition-allergens",
];
for (const name of examples)
  test(`Python example exact TS round trip: ${name}`, () => {
    const bytes = example(name);
    assert.deepEqual(writeRCPB(readRCPB(bytes)), bytes);
  });
test("CRC check value and nonzero byte offsets", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  const data = fixture("minimal"),
    large = concat(Uint8Array.of(99, 98, 97), data, Uint8Array.of(0));
  assert.equal(readRCPB(large.subarray(3, -1)).name, "Tea");
});
test("Python writes; TypeScript reads all exact numeric and UTF-8 boundaries; Python reopens TS edit", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "rcpb-cross-"));
  try {
    const from = path.join(dir, "python.rcpb"),
      to = path.join(dir, "typescript.rcpb");
    pythonBridge("write", from);
    const bytes = new Uint8Array(readFileSync(from)),
      r = readRCPB(bytes);
    assert.equal(r.name, "\ufeffThé 🍵\0 café");
    assert.equal(r.prep_seconds, 9007199254740993n);
    assert.equal(r.cook_seconds, (1n << 64n) - 1n);
    assert.equal(r.ingredients[0].quantity, "9223372036.854775807");
    assert.equal(r.ingredients[1].quantity, "0.000000001");
    assert.equal(r.equipment[0].settings[0].unit, "bar");
    assert.equal(r.steps[0].temperature.quantity, "-273.15");
    assert.deepEqual(writeRCPB(r), bytes);
    r.name = "Edited in TypeScript";
    writeFileSync(to, writeRCPB(r));
    const p = JSON.parse(pythonBridge("read", to));
    assert.equal(p.name, r.name);
    assert.equal(p.prep_seconds, "9007199254740993");
    assert.equal(p.revision, ((1n << 64n) - 2n).toString());
    assert.equal(
      p.unknown[0].payload,
      Buffer.from(r.unknown_sections[0].payload).toString("hex"),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test("TypeScript-created file opens and canonically re-encodes in Python", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "rcpb-ts-write-"));
  try {
    const input = path.join(dir, "ts.rcpb"),
      output = path.join(dir, "py.rcpb");
    const r = createRecipe({
      id: "cross.ts",
      name: "TypeScript café 🍵",
      servings: "1.25",
      revision: 9007199254740993n,
    });
    r.ingredients.push(
      createIngredient({
        id: "a",
        name: "Exact amount",
        quantity: "0.000000001",
        unit: "kg",
      }),
    );
    r.steps.push(
      createStep({
        id: "mix",
        description: "Mix",
        ingredient_ids: ["a"],
        duration_seconds: (1n << 64n) - 1n,
      }),
    );
    r.required_sections = ["NUTR"];
    writeFileSync(input, writeRCPB(r));
    const p = JSON.parse(pythonBridge("read", input));
    assert.equal(p.name, r.name);
    assert.equal(p.servings, "1.25");
    assert.equal(p.quantities[0], "1E-9");
    pythonBridge("roundtrip", input, output);
    assert.deepEqual(readFileSync(input), readFileSync(output));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test("unknown optional fields survive edits, including nested and embedded wrappers", () => {
  const unknown = {
    id: 60000,
    kind: 255,
    flags: 0,
    payload: Uint8Array.of(0, 255, 82, 67, 80, 66),
  };
  const state = () => ({
    unknown_fields: [structuredClone(unknown)],
    field_flags: {},
  });
  const child = createRecipe({ id: "child", name: "Child" });
  child.embedding_wire = state();
  const r = createRecipe({ id: "parent", name: "Parent", subrecipes: [child] });
  r.section_records.META = state();
  r.section_records.YILD = state();
  r.section_records.INGR = state();
  r.section_records.SUBR = state();
  r.ingredients.push(
    createIngredient({
      id: "a",
      name: "A",
      quantity: "1",
      unit: "g",
      wire: state(),
      substitutions: [
        {
          name: "Other",
          amount: { quantity: "2", unit: "g", wire: state() },
          notes: "",
          recipe_id: null,
          wire: state(),
        },
      ],
    }),
  );
  let loaded = readRCPB(writeRCPB(r));
  loaded.name = "Edited";
  loaded = readRCPB(writeRCPB(loaded));
  for (const s of [
    loaded.section_records.META,
    loaded.section_records.YILD,
    loaded.section_records.INGR,
    loaded.section_records.SUBR,
    loaded.subrecipes[0].embedding_wire,
    loaded.ingredients[0].wire,
    loaded.ingredients[0].substitutions[0].wire,
    loaded.ingredients[0].substitutions[0].amount.wire,
  ])
    assert.deepEqual(s.unknown_fields, [unknown]);
});
test("manually inserted future field and known required flags survive", () => {
  const data = addField(
    fixture("minimal"),
    "META",
    field(500, 255, Uint8Array.of(1, 2, 3)),
  );
  const r = readRCPB(data);
  assert.equal(r.section_records.META.unknown_fields[0].id, 500);
  assert.deepEqual(writeRCPB(r), data);
  const parts2 = parts(fixture("minimal"));
  parts2.push({
    code: "NUTR",
    version: 1,
    required: true,
    payload: record(field(1, 7, records(), 1)),
  });
  const required = frame(parts2);
  assert.deepEqual(writeRCPB(readRCPB(required)), required);
});
test("all truncation prefixes reject", () => {
  const data = fixture("minimal");
  for (let i = 0; i < data.length; i++)
    assert.throws(() => readRCPB(data.subarray(0, i)), RCPBError);
});
test("unknown required sections/fields and schema versions reject", () => {
  const p = parts(fixture("minimal"));
  assert.throws(
    () =>
      readRCPB(
        frame([
          ...p,
          {
            code: "XTRA",
            version: 1,
            required: true,
            payload: new Uint8Array(),
          },
        ]),
      ),
    CompatibilityError,
  );
  assert.throws(
    () =>
      readRCPB(
        addField(
          fixture("minimal"),
          "META",
          field(500, 255, new Uint8Array(), 1),
        ),
      ),
    CompatibilityError,
  );
  assert.throws(() => readRCPB(frame(p, { major: 2 })), CompatibilityError);
  const future = frame(
    [
      ...p,
      {
        code: "NUTR",
        version: 99,
        required: false,
        payload: Uint8Array.of(255, 1),
      },
    ],
    { minor: 8 },
  );
  assert.deepEqual(writeRCPB(readRCPB(future)), future);
});
for (const [label, bytes] of [
  ["UTF-8", Uint8Array.of(255)],
  ["overlong", Uint8Array.of(0xc0, 0x80)],
  ["surrogate", Uint8Array.of(0xed, 0xa0, 0x80)],
])
  test(`invalid text ${label}`, () => {
    const data = replaceSection(
      fixture("minimal"),
      "META",
      record(field(1, 1, new TextEncoder().encode("id")), field(2, 1, bytes)),
    );
    assert.throws(() => readRCPB(data), ValidationError);
  });
for (const value of ["\ud800", "\udfff", "A\ud800B"])
  test(`writer rejects unpaired UTF-16 ${JSON.stringify(value)}`, () =>
    assert.throws(
      () => writeRCPB(createRecipe({ name: value })),
      ValidationError,
    ));
for (const value of [
  "NaN",
  "Infinity",
  "1e100000",
  "1e-100000",
  "0.0000000001",
  "9223372036854775808",
  1.5,
])
  test(`decimal rejects ${value}`, () =>
    assert.throws(() => normalizeDecimal(value), ValidationError));
test("required whitespace follows spec, not JavaScript trim", () => {
  assert.equal(
    readRCPB(writeRCPB(createRecipe({ name: "\ufeff" }))).name,
    "\ufeff",
  );
  for (const value of ["\x1c", "\x85", "\u3000"])
    assert.throws(
      () => writeRCPB(createRecipe({ name: value })),
      ValidationError,
    );
});
for (const value of [
  "0000-01-01T00:00:00Z",
  "2026-02-30T00:00:00Z",
  "2025-02-29T00:00:00Z",
  "2026-12-04T24:00:00Z",
  "2026-12-04T00:00:00Z\n",
])
  test(`invalid date ${value}`, () =>
    assert.throws(
      () => writeRCPB(createRecipe({ name: "Date", created_at: value })),
      ValidationError,
    ));
test("identifier end anchors and prototype-looking IDs are safe", () => {
  for (const id of ["id\n", "../file", "_bad"])
    assert.throws(
      () => writeRCPB(createRecipe({ id, name: "ID" })),
      ValidationError,
    );
  const r = createRecipe({
    id: "constructor",
    name: "Safe",
    subrecipes: [createRecipe({ id: "toString", name: "Child" })],
  });
  r.ingredients.push(
    createIngredient({
      id: "constructor",
      name: "Child",
      quantity: "1",
      unit: "recipe",
      recipe_id: "toString",
    }),
  );
  assert.equal(readRCPB(writeRCPB(r)).id, "constructor");
});
test("duplicates, missing sections and reserved fields reject", () => {
  const p = parts(fixture("minimal"));
  assert.throws(() => readRCPB(frame([...p, p[0]])), ValidationError);
  assert.throws(() => readRCPB(frame(p.slice(1))), ValidationError);
  assert.throws(
    () =>
      readRCPB(
        addField(
          fixture("minimal"),
          "META",
          field(1, 1, new TextEncoder().encode("duplicate")),
        ),
      ),
    ValidationError,
  );
  assert.throws(
    () =>
      readRCPB(
        addField(
          fixture("minimal"),
          "META",
          field(500, 255, new Uint8Array(), 2),
        ),
      ),
    ValidationError,
  );
  const r = createRecipe({ name: "Duplicate" });
  r.ingredients = [
    createIngredient({ id: "a", name: "A", quantity: "1", unit: "g" }),
    createIngredient({ id: "a", name: "B", quantity: "1", unit: "g" }),
  ];
  assert.throws(() => writeRCPB(r), ValidationError);
});
test("count, length and resource bombs reject", () => {
  const data = fixture("minimal");
  assert.throws(() => readRCPB(data, { maxFileBytes: 40 }), LimitError);
  assert.throws(() => readRCPB(data, { maxTotalBytes: 40 }), LimitError);
  assert.throws(() => readRCPB(data, { maxSections: 3 }), LimitError);
  assert.throws(() => readRCPB(data, { maxTextBytes: 2 }), LimitError);
  assert.throws(
    () =>
      readRCPB(
        replaceSection(data, "INGR", record(field(1, 7, u32(0xffffffff)))),
      ),
    LimitError,
  );
  const bad = new Uint8Array(data);
  new DataView(bad.buffer).setBigUint64(48, (1n << 64n) - 1n, true);
  new DataView(bad.buffer).setUint32(32, crc32(bad.subarray(40)), true);
  new DataView(bad.buffer).setUint32(36, crc32(bad.subarray(0, 36)), true);
  assert.throws(() => readRCPB(bad), LimitError);
  assert.throws(() => readRCPB(data, { maxItems: 0 }), ValidationError);
});
test("noncanonical decimals and invalid scalar widths reject", () => {
  const data = fixture("minimal");
  for (const [coefficient, scale] of [
    [0n, 1],
    [120n, 1],
    [1n, 10],
  ]) {
    const d = new Uint8Array(9);
    new DataView(d.buffer).setBigInt64(0, coefficient, true);
    d[8] = scale;
    assert.throws(
      () => readRCPB(replaceSection(data, "YILD", record(field(1, 3, d)))),
      ValidationError,
    );
  }
  for (const payload of [new Uint8Array(), Uint8Array.of(1), new Uint8Array(9)])
    assert.throws(
      () =>
        readRCPB(
          replaceSection(
            data,
            "META",
            record(
              field(1, 1, new TextEncoder().encode("id")),
              field(2, 1, new TextEncoder().encode("Name")),
              field(15, 2, payload),
            ),
          ),
        ),
      ValidationError,
    );
});
test("malformed checksum and data corruption reject", () => {
  const data = fixture("minimal");
  for (const position of [0, 5, 36, 64, data.length - 1]) {
    const bad = new Uint8Array(data);
    bad[position] ^= 1;
    assert.throws(() => readRCPB(bad), RCPBError);
  }
});
test("deterministic malformed corpus never leaks native parser exceptions", () => {
  let seed = 0x52435042;
  const next = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return seed >>> 0;
  };
  for (let n = 0; n < 700; n++) {
    const bytes =
      n < 200
        ? new Uint8Array(next() % 512)
        : new Uint8Array(fixture(n % 2 ? "minimal" : "exact-quantity"));
    if (n < 200) for (let i = 0; i < bytes.length; i++) bytes[i] = next() % 256;
    else bytes[next() % bytes.length] ^= 1;
    try {
      const r = readRCPB(bytes);
      assert.deepEqual(writeRCPB(readRCPB(writeRCPB(r))), writeRCPB(r));
    } catch (error) {
      assert.ok(error instanceof RCPBError, `${error}`);
    }
  }
});
