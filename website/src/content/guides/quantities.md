---
title: "Quantities and units"
description: "Keep measurements exact and convert only with a compatible basis."
group: "Specification"
order: 20
---

A stored decimal contains a signed 64-bit coefficient and a scale from 0 to 9.
Its value is `coefficient × 10⁻ˢᶜᵃˡᵉ`. For `12.5`, the coefficient is 125 and the
scale is 1. Canonical encoding removes trailing decimal zeros; zero uses scale 0.

The coefficient range is `−9223372036854775808` through `9223372036854775807`.
NaN, infinity, binary floats and silently rounded quantities are not supported.
The TypeScript model uses strings, such as `"0.125"`. Python accepts strings,
integers and `Decimal`.

## Unit families

| Family | Examples |
| --- | --- |
| Mass | `ug`, `mg`, `g`, `kg`, `oz`, `lb` |
| Volume | `ml`, `l`, `tsp_us`, `tbsp_us`, `fl_oz_us`, `cup_us` |
| Separate count dimensions | `count`, `serving`, `batch`, `recipe` |
| Temperature | `degC`, `degF`, `K` |

The US volume units are US liquid customary units. They are not imperial or US dry
measures. Count, serving, batch and whole recipe are separate dimensions.

```ts
import { convertQuantity } from "@rcpb/codec";

const grams = convertQuantity("1", "oz", "g");
const millilitres = convertQuantity("1", "cup_us", "ml");
const celsius = convertQuantity("350", "degF", "degC", {
  decimalPlaces: 2,
});
```

The conversion helper rounds its output half-even to the requested decimal places
(nine by default). Nutrition uses exact rational conversions internally. A report
or conversion result is not automatically a representable stored measurement.

Mass-to-volume conversion requires an explicit ingredient density in g/ml. There
is no built-in density lookup. Temperatures use affine conversion, and values
below absolute zero are invalid.

## Scale a recipe

`scaleRecipe(recipe, "2")` and Python's `scale_recipe(recipe, "2")` return copies.
They scale ingredients, servings, total yield and declared batch size. They retain
physical serving size, times, temperatures, ingredient nutrition bases and child
definitions. Declared recipe/serving nutrition and whole-batch production costs
are cleared for a fresh declaration; revision increments. Unrepresentable results
fail atomically.

See the full [units and scaling contract](/docs/specification/#7-units-conversion-and-scaling).
