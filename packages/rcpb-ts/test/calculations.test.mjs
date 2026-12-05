// Copyright 2026 Daniil Kozar. SPDX-License-Identifier: Apache-2.0
// Numeric fixtures are synthetic arithmetic inputs, not food composition claims.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {
  readRCPB,
  writeRCPB,
  createRecipe,
  createIngredient,
  calculateNutrition,
  scaleRecipe,
  scaleToServings,
  convertQuantity,
  normalizeDecimal,
  ValidationError,
  ConversionError,
  CompatibilityError,
  LimitError,
} from "../dist/index.js";
import { example, pythonBridge, root } from "./helpers.mjs";
const nutrient = (
  id,
  value,
  unit = id === "energy" ? "kcal" : "g",
  digits = 3n,
) => ({
  id,
  value,
  unit,
  source: "Synthetic arithmetic test fixture, not food data",
  method: "estimated",
  significant_digits: digits,
});
const panel = (id, values, basis = "100", unit = "g") => ({
  scope: "ingredient",
  basis_quantity: basis,
  basis_unit: unit,
  nutrients: values,
  target_id: id,
});
function recipe() {
  return createRecipe({
    id: "synthetic",
    name: "Synthetic calculation fixture",
    servings: "2",
    ingredients: [
      createIngredient({ id: "a", name: "A", quantity: "100", unit: "g" }),
      createIngredient({ id: "b", name: "B", quantity: "50", unit: "g" }),
    ],
    nutrition: [
      panel("a", [
        nutrient("energy", "200"),
        nutrient("protein", "10"),
        nutrient("carbohydrate", "20"),
        nutrient("fat", "8"),
      ]),
      panel("b", [
        nutrient("energy", "400"),
        nutrient("protein", "20"),
        nutrient("carbohydrate", "40"),
        nutrient("fat", "16"),
      ]),
    ],
  });
}
for (const name of [
  "vanilla-latte",
  "espresso",
  "vanilla-syrup",
  "chocolate-chip-cookies",
  "latte-with-subrecipe",
  "milk-nutrition-allergens",
])
  test(`nutrition agrees with Python for every stored nutrient: ${name}`, () => {
    const result = calculateNutrition(readRCPB(example(name))),
      python = JSON.parse(
        pythonBridge("nutrition", path.join(root, "examples", name + ".rcpb")),
      );
    for (const [id, value] of Object.entries(python)) {
      const ts = result.total[id];
      assert.equal(ts.status, value.status, id);
      assert.equal(ts.unit, value.unit, id);
      assert.equal(ts.significantDigits, value.significantDigits, id);
      assert.equal(ts.missing.length, value.missing, id);
      assert.equal(
        ts.value === null ? null : normalizeDecimal(ts.value),
        value.value === null ? null : normalizeDecimal(value.value),
        id,
      );
    }
  });
test("macro totals, serving values and changed ingredient amounts", () => {
  const r = recipe(),
    report = calculateNutrition(r);
  for (const [id, value] of Object.entries({
    energy: "400",
    protein: "20.0",
    carbohydrate: "40.0",
    fat: "16.0",
  })) {
    assert.equal(
      normalizeDecimal(report.total[id].value),
      normalizeDecimal(value),
    );
    assert.equal(report.total[id].status, "complete");
  }
  assert.equal(report.perServing.energy.value, "200");
  r.ingredients[0].quantity = "200";
  assert.equal(calculateNutrition(r).total.energy.value, "600");
});
test("partial, unavailable and known zero remain distinct", () => {
  const r = recipe();
  r.nutrition.pop();
  let result = calculateNutrition(r).total.energy;
  assert.equal(result.value, "200");
  assert.equal(result.status, "partial");
  r.nutrition[0].nutrients[0].value = "0";
  result = calculateNutrition(r).total.energy;
  assert.equal(result.value, "0");
  assert.equal(result.status, "partial");
  r.nutrition = [];
  result = calculateNutrition(r).total.energy;
  assert.equal(result.value, null);
  assert.equal(result.status, "unavailable");
  assert.equal(
    calculateNutrition(createRecipe({ name: "Empty" })).total.energy.status,
    "unavailable",
  );
});
test("energy is not inferred from macros or stored whole-recipe totals", () => {
  const r = recipe();
  r.nutrition.forEach(
    (p) => (p.nutrients = p.nutrients.filter((n) => n.id !== "energy")),
  );
  r.nutrition.push({
    scope: "recipe",
    basis_quantity: "1",
    basis_unit: "recipe",
    target_id: "",
    nutrients: [nutrient("energy", "999")],
  });
  const report = calculateNutrition(r);
  assert.equal(report.total.energy.value, null);
  assert.equal(report.total.protein.status, "complete");
});
test("per-serving calculation divides the unrounded total", () => {
  const r = createRecipe({
    name: "Rounding",
    servings: "7",
    ingredients: [
      createIngredient({ id: "a", name: "A", quantity: "2", unit: "g" }),
    ],
    nutrition: [panel("a", [nutrient("energy", "1")], "3")],
  });
  const report = calculateNutrition(r);
  assert.equal(report.total.energy.value, "0.667");
  assert.equal(report.perServing.energy.value, "0.0952");
});
for (const [value, digits, expected] of [
  ["1.25", 2n, "1.2"],
  ["1.35", 2n, "1.4"],
  ["0.000009999", 3n, "0.0000100"],
  ["9999", 3n, "10000"],
  ["1.234567895", 9n, "1.23456790"],
])
  test(`exact half-even significant reporting ${value}`, () => {
    const r = createRecipe({
      name: "Rounding",
      ingredients: [
        createIngredient({ id: "a", name: "A", quantity: "1", unit: "g" }),
      ],
      nutrition: [panel("a", [nutrient("energy", value, "kcal", digits)], "1")],
    });
    assert.equal(
      calculateNutrition(r, { significantDigits: 9, nutrients: ["energy"] })
        .total.energy.value,
      expected,
    );
  });
test("source precision limits output, and named serving sizes are explicit", () => {
  const r = recipe();
  r.nutrition[0].nutrients[0].significant_digits = 1n;
  r.serving_options = [{ name: "large", servings: "1.5", amount: null }];
  const report = calculateNutrition(r, { portion: "large" });
  assert.equal(report.total.energy.significantDigits, 1);
  assert.equal(report.portion.energy.value, "300");
  r.serving_options.push({ name: "large", servings: "2", amount: null });
  assert.doesNotThrow(() => writeRCPB(r));
  assert.throws(
    () => calculateNutrition(r, { portion: "large" }),
    ValidationError,
  );
});
for (const [id, value, unit, resultUnit, expected] of [
  ["protein", "1000", "mg", "g", "1"],
  ["sodium", "1", "g", "mg", "1000"],
  ["vitamin_d", "0.0026", "mg", "ug", "2.6"],
  ["iron", "1", "mg", "g", "0.001"],
  ["caffeine", "0.05", "g", "mg", "50"],
])
  test(`nutrient unit ${id}`, () => {
    const r = createRecipe({
      name: "Units",
      ingredients: [
        createIngredient({ id: "a", name: "A", quantity: "1", unit: "g" }),
      ],
      nutrition: [panel("a", [nutrient(id, value, unit)], "1")],
    });
    const n = calculateNutrition(r, { nutrients: [id] }).total[id];
    assert.equal(n.unit, resultUnit);
    assert.equal(normalizeDecimal(n.value), expected);
  });
for (const [amount, source, target, expected] of [
  ["1", "kg", "g", "1000"],
  ["1", "lb", "g", "453.59237"],
  ["1", "oz", "g", "28.349523125"],
  ["1", "cup_us", "ml", "236.5882365"],
  ["1", "tbsp_us", "tsp_us", "3"],
  ["32", "degF", "degC", "0"],
  ["212", "degF", "degC", "100"],
  ["0", "K", "degF", "-459.67"],
])
  test(`conversion ${source} to ${target}`, () =>
    assert.equal(
      normalizeDecimal(convertQuantity(amount, source, target)),
      expected,
    ));
test("mass-volume and count conversions require an explicit basis", () => {
  assert.throws(() => convertQuantity("1", "g", "ml"), ConversionError);
  assert.throws(() => convertQuantity("1", "count", "g"), ConversionError);
  assert.throws(
    () => convertQuantity("1", "serving", "count"),
    ConversionError,
  );
  assert.throws(() => convertQuantity("-1", "K", "degC"), ConversionError);
  assert.equal(
    normalizeDecimal(
      convertQuantity("10", "ml", "g", { density_g_per_ml: "1.25" }),
    ),
    "12.5",
  );
});
test("nutrition density is never inferred", () => {
  const r = recipe();
  r.ingredients[0].quantity = "50";
  r.ingredients[0].unit = "ml";
  let n = calculateNutrition(r).total.energy;
  assert.equal(n.status, "partial");
  assert.equal(n.value, "200");
  r.ingredients[0].density_g_per_ml = "2";
  assert.equal(calculateNutrition(r).total.energy.value, "400");
});
test("scaling is exact, atomic and keeps bases and child definitions unchanged", () => {
  const r = recipe();
  r.total_yield = { quantity: "150", unit: "g" };
  r.serving_size = { quantity: "75", unit: "g" };
  r.nutrition.push({
    scope: "recipe",
    basis_quantity: "1",
    basis_unit: "recipe",
    target_id: "",
    nutrients: [nutrient("energy", "400")],
  });
  r.professional = {
    batch_size: { quantity: "150", unit: "g" },
    waste_percent: null,
    yield_percent: null,
    storage: "",
    shelf_life_seconds: null,
    safety: [],
    ingredient_costs: [],
    production_costs: [
      {
        name: "Synthetic",
        amount: "1",
        currency: "USD",
        effective_at: "2026-12-04T00:00:00Z",
      },
    ],
    production_notes: "",
    suppliers: [],
  };
  const before = structuredClone(r),
    out = scaleRecipe(r, "1.25");
  assert.deepEqual(r, before);
  assert.equal(out.ingredients[0].quantity, "125");
  assert.equal(out.ingredients[1].quantity, "62.5");
  assert.equal(out.total_yield.quantity, "187.5");
  assert.equal(out.serving_size.quantity, "75");
  assert.equal(out.professional.batch_size.quantity, "187.5");
  assert.deepEqual(out.professional.production_costs, []);
  assert.equal(out.nutrition.length, 2);
  assert.equal(out.revision, 2n);
  assert.equal(calculateNutrition(out).total.energy.value, "500");
  assert.equal(calculateNutrition(out).perServing.energy.value, "200");
});
test("rational serving target and inexact scaling failures", () => {
  const r = createRecipe({
    name: "Three",
    servings: "3",
    ingredients: [createIngredient({ name: "A", quantity: "3", unit: "g" })],
  });
  assert.equal(scaleToServings(r, "1").ingredients[0].quantity, "1");
  for (const factor of ["0", "-1", "NaN", "9223372036854775807"])
    assert.throws(() => scaleRecipe(r, factor), ValidationError);
  r.ingredients[0].quantity = "0.000000001";
  assert.throws(() => scaleRecipe(r, "0.1"), ValidationError);
  r.revision = (1n << 64n) - 1n;
  assert.throws(() => scaleRecipe(r, "1"), ValidationError);
});
test("scaling refuses to silently drop unknown declaration data", () => {
  const r = recipe();
  r.nutrition.push({
    scope: "recipe",
    basis_quantity: "1",
    basis_unit: "recipe",
    target_id: "",
    nutrients: [],
    wire: {
      unknown_fields: [
        { id: 999, kind: 255, flags: 0, payload: Uint8Array.of(1) },
      ],
      field_flags: {},
    },
  });
  assert.throws(() => scaleRecipe(r, "2"), CompatibilityError);
});
test("nested totals, whole-recipe fractions, explicit override and missing yields", () => {
  const child = recipe();
  child.total_yield = { quantity: "200", unit: "g" };
  const r = createRecipe({
    id: "parent",
    name: "Parent",
    servings: "2",
    subrecipes: [child],
    ingredients: [
      createIngredient({
        id: "c",
        name: "Child",
        quantity: "50",
        unit: "g",
        recipe_id: child.id,
      }),
    ],
  });
  assert.equal(calculateNutrition(r).total.energy.value, "100");
  const scaled = scaleRecipe(r, "2");
  assert.deepEqual(scaled.subrecipes[0], child);
  assert.equal(calculateNutrition(scaled).total.energy.value, "200");
  r.ingredients[0].unit = "recipe";
  r.ingredients[0].quantity = "0.5";
  assert.equal(calculateNutrition(r).total.energy.value, "200");
  r.ingredients[0].unit = "g";
  child.total_yield = null;
  assert.equal(calculateNutrition(r).total.energy.status, "unavailable");
  r.nutrition = [panel("c", [nutrient("energy", "777")], "0.5")];
  assert.equal(calculateNutrition(r).total.energy.value, "777");
});
test("cycles in unused alternatives and references are still rejected", () => {
  for (const kind of ["ingredient", "substitution", "variation", "reference"]) {
    const r = createRecipe({
      id: "root",
      name: "Cycle",
      ingredients: [
        createIngredient({ id: "a", name: "A", quantity: "1", unit: "g" }),
      ],
    });
    const sub = { name: "Self", amount: null, notes: "", recipe_id: "root" };
    if (kind === "ingredient") r.ingredients[0].recipe_id = "root";
    if (kind === "substitution") r.ingredients[0].substitutions = [sub];
    if (kind === "variation")
      r.variations = [
        {
          id: "v",
          name: "Self",
          notes: "",
          changes: [{ ingredient_id: "a", substitution: sub }],
        },
      ];
    if (kind === "reference")
      r.references = [
        {
          id: "ref",
          kind: "recipe",
          recipe_id: "root",
          title: "",
          uri: "",
          attribution: "",
        },
      ];
    assert.throws(() => writeRCPB(r), ValidationError);
  }
});
test("calculation budgets and shared-graph report expansion are bounded", () => {
  const r = recipe();
  assert.throws(
    () => calculateNutrition(r, { limits: { maxCalculationBits: 8 } }),
    LimitError,
  );
  assert.throws(
    () => calculateNutrition(r, { limits: { maxCalculationOperations: 1 } }),
    LimitError,
  );
  const nodes = Array.from({ length: 14 }, (_, i) =>
    createRecipe({ id: "node" + i, name: "Node" }),
  );
  const root = createRecipe({ id: "root", name: "Root", subrecipes: nodes });
  for (const [i, current] of [root, ...nodes.slice(0, -1)].entries())
    current.ingredients = ["a", "b"].map((id) =>
      createIngredient({
        id,
        name: "Child",
        quantity: "1",
        unit: "recipe",
        recipe_id: nodes[i].id,
      }),
    );
  nodes.at(-1).ingredients = [
    createIngredient({
      id: "unknown",
      name: "Unknown",
      quantity: "1",
      unit: "g",
    }),
  ];
  assert.doesNotThrow(() => writeRCPB(root));
  assert.throws(
    () => calculateNutrition(root, { nutrients: ["energy"] }),
    LimitError,
  );
});
test("embedding, images and record nesting use bounded profiles", () => {
  const child = readRCPB(example("vanilla-latte"));
  const root = createRecipe({
    id: "parent",
    name: "Parent",
    subrecipes: [child],
  });
  const bytes = writeRCPB(root);
  assert.throws(() => readRCPB(bytes, { maxRecipes: 1 }), LimitError);
  assert.throws(() => readRCPB(bytes, { maxImageBytes: 8 }), LimitError);
  root.subrecipes.push(structuredClone(child));
  root.subrecipes[1].id = "other";
  assert.throws(
    () => writeRCPB(root, { maxTotalImageBytes: child.media[0].data.length }),
    LimitError,
  );
  child.ingredients[0].substitutions = [
    {
      name: "Other",
      amount: { quantity: "1", unit: "g" },
      notes: "",
      recipe_id: null,
    },
  ];
  assert.throws(() => writeRCPB(child, { maxRecordDepth: 1 }), LimitError);
});
test("runtime model validation never truncates preserved flags or leaks missing-list TypeErrors", () => {
  const r = createRecipe({ name: "Defaults", serving_options: undefined });
  assert.deepEqual(r.serving_options, []);
  const invalid = structuredClone(r);
  invalid.serving_options = undefined;
  assert.throws(() => writeRCPB(invalid), ValidationError);
  r.section_records.META = {
    unknown_fields: [
      { id: 999, kind: 255, flags: 2 ** 32, payload: Uint8Array.of(1) },
    ],
    field_flags: {},
  };
  assert.throws(() => writeRCPB(r), ValidationError);
});
test("removing PROF cannot silently orphan unknown section fields", () => {
  const r = readRCPB(example("chocolate-chip-cookies"));
  r.section_records.PROF = {
    unknown_fields: [
      { id: 999, kind: 255, flags: 0, payload: Uint8Array.of(1) },
    ],
    field_flags: {},
  };
  const decoded = readRCPB(writeRCPB(r));
  decoded.professional = null;
  assert.throws(() => writeRCPB(decoded), CompatibilityError);
});

test("ambiguous duplicate PROF preservation metadata rejects without loss", () => {
  const r = readRCPB(example("chocolate-chip-cookies"));
  r.professional.wire = {unknown_fields:[{id:999,kind:255,flags:0,payload:Uint8Array.of(2)}],field_flags:{}};
  assert.throws(() => writeRCPB(r), CompatibilityError);
});
