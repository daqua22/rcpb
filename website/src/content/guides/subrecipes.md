---
title: "Sub-recipes and references"
description: "Keep nested recipe definitions portable and resolve them by identity."
group: "Specification"
order: 50
---

An ingredient can reference another recipe through `recipe_id`. The optional
`SUBR` section can embed that recipe as a complete RCPB file, with its own header,
sections and checksums. No proprietary server is needed to resolve embedded data.

All recipe IDs across the embedding tree must be unique. A child definition can
be referenced by more than one ingredient without being embedded more than once.
Recipe references resolve against the complete tree, so sibling references work.

## Reference a known yield

```ts
import {
  createIngredient,
  createRecipe,
  readRCPB,
} from "@rcpb/codec";

const syrup = readRCPB(syrupBytes);
const portion = createRecipe({
  name: "Vanilla syrup portion",
  servings: "1",
  subrecipes: [syrup],
  ingredients: [createIngredient({
    name: "Vanilla syrup",
    quantity: "20",
    unit: "g",
    recipe_id: syrup.id,
  })],
});
```

The existing [vanilla syrup example](/downloads/examples/vanilla-syrup.rcpb) has a
declared 500 g total yield. A 20 g reference consumes that fraction of the child's
calculated nutrition. A quantity in unit `recipe` instead represents whole child
recipes, so `"0.5"` means half its complete yield.

Physical-unit contributions need compatible yield units, or an explicit density
for mass/volume conversion. Missing yield or incompatible units makes the
contribution missing; it does not trigger a lookup or guessed conversion.

## Self-contained files

An unresolved recipe ID is allowed, but the file is not self-contained and its
missing contribution must be reported. URIs are inert text. Readers never fetch
missing recipes or open referenced local files automatically.

Resolved reference graphs must be acyclic, including references in substitutions,
variations and `REFS`. Embedding must also be finite. The default limits allow
eight embedded levels, 256 recipes including the root, and reference paths of at
most 32 edges.

Try the [embedded latte example](/downloads/examples/latte-with-subrecipe.rcpb),
or read the [canonical section schemas](/docs/specification/#5-sections-and-schemas).
