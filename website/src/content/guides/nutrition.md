---
title: "Nutrition"
description: "Calculate known contributions without turning missing data into zero."
group: "Specification"
order: 30
---

`NUTR` stores panels for an ingredient, the whole recipe or one serving. Ingredient
panels declare a basis quantity and unit. Every nutrient value includes a unit,
source, method and significant-digit limit.

Methods are `measured`, `manufacturer` and `estimated`. These record provenance
supplied by the author. They are not independent verification by this project.
There is no separate “manual” or “verified” nutrient enum in wire 1.0.

## Calculated totals

For each ingredient, the engine converts its amount into the panel's basis unit,
applies the nutrient values and sums exact rational contributions. A resolved
embedded recipe can supply a contribution when the explicit ingredient snapshot
lacks the requested nutrient.

Stored recipe/serving panels are separate declarations. They are shown as supplied
data and are not silently reused as recalculation inputs, because edits may have
made them stale. Energy is not inferred from macronutrients.

```ts
import { calculateNutrition } from "@rcpb/codec";

const report = calculateNutrition(recipe, {
  nutrients: ["energy", "protein", "carbohydrate", "fat"],
  significantDigits: 3,
});
```

Results are keyed by nutrient ID in `total` and `perServing`; a named portion can
also populate `portion`. Each result has a value string or null, a unit, coverage
status, missing ingredient paths and its reporting precision.

| Status | Meaning |
| --- | --- |
| `complete` | Every listed ingredient has the requested value |
| `partial` | The number is a known subtotal; some contributions are missing |
| `unavailable` | No contribution is known; the value is null |

Zero is known only when explicitly provided. An estimated value can have complete
coverage; “complete” describes coverage, not analytical certainty.

Per-serving values divide the unrounded total before final half-even
significant-digit rounding. The least precise contributing snapshot caps output
precision. Named portions multiply by their declared number of base servings.

The [milk example](/downloads/examples/milk-nutrition-allergens.rcpb) has complete
coverage of its stored nutrient IDs. Latte, syrup and cookie examples contain
partial data. See [the nutrition schema](/docs/specification/#5-sections-and-schemas)
for the full nutrient registry and calculation contract.
