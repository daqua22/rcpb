---
title: "Python"
description: "Create, validate, scale and inspect recipes with the reference library."
group: "Developers"
order: 10
---

The Python reference implementation requires Python 3.12 or newer and has no
runtime dependencies. Install it from the
[source repository](https://github.com/daqua22/rcpb):

```bash
git clone https://github.com/daqua22/rcpb.git
cd rcpb
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e .
```

On Windows, activate with `.venv\Scripts\Activate.ps1`.

## Create and reopen a recipe

```python
from rcpb import Ingredient, Recipe, RCPBReader, RCPBWriter, Step

milk = Ingredient(name="Whole milk", quantity="240", unit="ml", id="milk")
recipe = Recipe(name="Milk portion", servings="1", ingredients=[milk])
recipe.steps.append(Step("Measure one portion.", ingredient_ids=[milk.id]))

RCPBWriter.write(recipe, "milk.rcpb")
loaded = RCPBReader.read("milk.rcpb")
assert loaded.ingredients[0].quantity == milk.quantity
```

Quantities accept decimal strings, integers or `Decimal`. Floats are rejected.
Reading checks structure, checksums and recipe semantics. Writing validates before
atomically replacing the destination file.

## Calculate and scale

```python
from rcpb import calculate_nutrition, scale_recipe

report = calculate_nutrition(loaded)
print(report.total["energy"].status)
scaled = scale_recipe(loaded, "2")
RCPBWriter.write(scaled, "milk-double.rcpb")
```

This newly created recipe has no nutrition snapshot, so its calculated energy is
unavailable. The library does not look up or invent milk nutrition.

## Use the CLI

```bash
rcpb info milk.rcpb
rcpb validate milk.rcpb
rcpb inspect milk.rcpb
rcpb nutrition milk.rcpb
rcpb scale milk.rcpb --factor 2 --output milk-double.rcpb
```

`dumps` and `loads` operate on bytes. `validate_recipe` checks model semantics;
`RCPBReader.inspect` reports validated section offsets and lengths. See the
[API guide](/docs/api/) for the Python and TypeScript naming differences.

Python preserves unknown optional sections but currently drops unknown optional
fields inside known records. See [compatibility](/docs/compatibility/) before
editing files produced by newer implementations.
