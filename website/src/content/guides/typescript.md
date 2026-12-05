---
title: "TypeScript"
description: "Use the browser-native codec without a Python process or server."
group: "Developers"
order: 20
---

`@rcpb/codec` implements wire format 1.0 using `Uint8Array`, `DataView` and BigInt.
It has no runtime dependencies and does not call Python. The current package is
the unpublished npm candidate `1.0.0-rc.1`.

## Build from source

Use the Node version declared by the repository's `package.json`:

```bash
git clone https://github.com/daqua22/rcpb.git
cd rcpb
npm ci
npm run build:sdk
```

Workspace applications can then import `@rcpb/codec`. For a separate project,
download [rcpb-codec.tgz](/downloads/rcpb-codec.tgz), then install that local file:

```bash
npm install ./rcpb-codec.tgz
```

The package name is an import identifier, not a claim that it is available from
the public npm registry.

## Create genuine binary bytes

```ts
import {
  createIngredient,
  createRecipe,
  createStep,
  readRCPB,
  writeRCPB,
} from "@rcpb/codec";

const milk = createIngredient({
  id: "milk",
  name: "Whole milk",
  quantity: "240",
  unit: "ml",
});

const recipe = createRecipe({
  name: "Milk portion",
  servings: "1",
  ingredients: [milk],
  steps: [createStep({
    description: "Measure one portion.",
    ingredient_ids: [milk.id],
  })],
});

const bytes = writeRCPB(recipe);
const reopened = readRCPB(bytes);
```

The model follows the specification's `snake_case` field names. Decimal quantities
are strings. Unsigned 64-bit fields, including `revision` and durations, are
`bigint`; use `1n`, not `1`, when supplying one explicitly.

Keep wire metadata attached when editing imported objects. It records opaque
fields and section wrappers needed to preserve future optional data. See the
[compatibility guide](/docs/compatibility/), [browser integration](/docs/browser/)
and [Node.js integration](/docs/node/).
