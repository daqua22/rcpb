# @rcpb/codec

Independent TypeScript implementation of RCPB wire **1.0**. Package candidate:
**1.0.0-rc.1**. Copyright 2026 Daniil Kozar; Apache-2.0 (see LICENSE and NOTICE).

This package is prepared for npm publication but has **not** been published or
registered. The proposed package scope requires ownership verification before
publication. Install from this monorepo or from the website's generated tarball.

```bash
npm ci
npm run build:sdk
npm test
```

```ts
import {createRecipe,createIngredient,readRCPB,writeRCPB,calculateNutrition} from '@rcpb/codec';
const recipe=createRecipe({name:'Coffee',servings:'1'});
recipe.ingredients.push(createIngredient({name:'Espresso',quantity:'36',unit:'g'}));
const bytes=writeRCPB(recipe);
const reopened=readRCPB(bytes);
console.log(calculateNutrition(reopened).total.energy); // unavailable: no nutrition supplied
```

Browser code uses Uint8Array, DataView, TextEncoder/TextDecoder, structuredClone
and BigInt. It imports no Node modules and has no runtime dependencies. Node.js
callers perform their own file I/O and pass Uint8Array/Buffer views. Every u64
field uses `bigint`; every stored decimal uses an exact string. JavaScript Number
inputs are rejected for decimal fields. Decimal input syntax accepts signed
decimal strings and scientific notation; surrounding whitespace/underscores are
not accepted. Writer output is normalized to the signed-64 / scale-9 wire domain.

Exports: `readRCPB`, `writeRCPB`, `inspectRCPB`, `validateRecipe`, `createRecipe`,
`createIngredient`, `createStep`, `scaleRecipe`, `scaleToServings`,
`calculateNutrition`, `convertQuantity`, `UNITS`, `DEFAULT_LIMITS`, error classes
and all recipe types. API guides are on the website and under
`website/src/content/guides/`; the normative contract remains root `SPEC.md`.

Unknown optional sections and nested fields are retained as raw bytes. Section
wrapper states live in `Recipe.section_records`, an embedded file's wrapper state
in `Recipe.embedding_wire`, and nested record states in each record's optional
`wire` property. Editors should retain these metadata objects. Opaque payload
semantics can become stale after an edit. Scaling rejects when clearing known
declarations would discard their unrecognized fields. The website warns before
scaling and prevents removal of records carrying opaque data.

Calculations use bounded exact rational BigInt arithmetic until final half-even
significant-digit reporting. The result contains `total`, `perServing`, and
`portion` Records. `complete` describes coverage, not independent verification.
Unknown values are partial/unavailable, never silently zero. Stored recipe and
serving totals remain separate declarations and are not recalculation fallbacks.

The default `Limits` match the reference profile; browser tools use a lower
published profile and a worker timeout. Header/section/record counts, recursion,
file/image bytes, rational size, operations and missing-path expansion are bounded.
No reader fetches URIs, decodes images or executes embedded data. Consumers must
apply separate image dimension budgets, escape user text and handle unsupported
required semantics as errors.

The test suite uses the frozen golden files and bidirectional Python tests.
`RCPB_PYTHON` selects the Python interpreter in the interop tests when needed.
