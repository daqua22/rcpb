---
title: "API reference"
description: "Public codec, model, conversion and calculation entry points."
group: "Developers"
order: 60
---

The TypeScript package exports ESM and declarations from `@rcpb/codec`. Decimal
model values are strings, u64 values are BigInt, byte fields are Uint8Array, and
schema property names use `snake_case`.

## TypeScript functions

| Function | Result |
| --- | --- |
| `readRCPB(bytes, limits?)` | A decoded and validated `Recipe` |
| `writeRCPB(recipe, limits?)` | Valid RCPB bytes as Uint8Array |
| `inspectRCPB(bytes, limits?)` | Validated file and section metadata |
| `validateRecipe(recipe, limits?)` | Returns normally or throws a codec error |
| `createRecipe({ name, ...fields })` | A recipe with schema defaults |
| `createIngredient({ name, quantity, unit, ...fields })` | An ingredient with defaults |
| `createStep({ description, ...fields })` | An instruction with defaults |
| `scaleRecipe(recipe, factor, limits?)` | A scaled copy using a decimal-string factor |
| `scaleToServings(recipe, servings, limits?)` | A copy scaled to an exact serving count |
| `calculateNutrition(recipe, options?)` | Totals, per-serving and optional named-portion results |
| `convertQuantity(amount, source, target, options?)` | A converted decimal string |

Reader, writer, validator, inspector and scaling limits accept `Partial<Limits>`.
Nutrition options accept `nutrients`, `significantDigits`, `portion` and `limits`.
Conversion options accept `decimalPlaces` and `density_g_per_ml`.

Nutrition maps are keyed by nutrient ID. Each result contains `value` (string or
null), `unit`, `status`, `missing` (paths) and `significantDigits`. The report uses
`total`, `perServing` and `portion`. Coverage statuses are `complete`, `partial`
and `unavailable`.

Factories create new objects. When editing an imported recipe, retain its wire
metadata and existing fields rather than reconstructing a smaller object from
the visible form values. Model defaults do not excuse missing required wire fields.

## Python equivalents

| TypeScript | Python |
| --- | --- |
| `readRCPB` / `writeRCPB` | `loads` / `dumps` |
| File-system integration | `RCPBReader.read` / `RCPBWriter.write` |
| `inspectRCPB` | `inspect_bytes` / `RCPBReader.inspect` |
| `validateRecipe` | `validate_recipe` |
| `scaleRecipe` / `scaleToServings` | `scale_recipe` / `scale_to_servings` |
| `calculateNutrition` | `calculate_nutrition` |
| `convertQuantity` | `convert_quantity` |

Python report names include `per_serving` and `significant_digits`. Its quantities
use Decimal, and byte fields use bytes.

## Errors

`ValidationError`, `CompatibilityError`, `LimitError` and `ConversionError` extend
`RCPBError`. Catch expected codec errors at the application boundary and show a
clear message. Keep I/O and unexpected programming errors separate.

The [canonical specification](/docs/specification/) defines validation semantics;
the package's TypeScript declarations define exact callable types.
