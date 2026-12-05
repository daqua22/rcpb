---
title: "Node.js integration"
description: "Read and write recipe files from an ESM Node.js application."
group: "Developers"
order: 40
---

Build the workspace SDK or install its
[downloadable tarball](/downloads/rcpb-codec.tgz) as described in the
[TypeScript guide](/docs/typescript/). The package exports ESM and type declarations.
Browser-facing codec code does not depend on Node's file system APIs.

## Read, edit and write

```ts
import { readFile, writeFile } from "node:fs/promises";
import { readRCPB, writeRCPB } from "@rcpb/codec";

const bytes = await readFile("recipe.rcpb");
const recipe = readRCPB(bytes);

recipe.description = "A revised description.";
recipe.revision += 1n;

await writeFile("edited.rcpb", writeRCPB(recipe));
```

A Node Buffer is a Uint8Array. The reader respects its byte offset and length,
including when it is a slice of another buffer.

`writeRCPB` validates and returns bytes; the example's `writeFile` call controls
filesystem replacement. Applications needing atomic replacement should write a
temporary file in the destination directory and rename it after a successful
write. Validate before changing the destination, and never overwrite an input
file merely because reading it succeeded.

## Inspect or scale

```ts
import {
  calculateNutrition,
  inspectRCPB,
  scaleRecipe,
} from "@rcpb/codec";

const structure = inspectRCPB(bytes);
const doubled = scaleRecipe(recipe, "2");
const nutrition = calculateNutrition(doubled);
await writeFile("doubled.rcpb", writeRCPB(doubled));
```

`inspectRCPB` validates before exposing section metadata. Nutrition reports keep
missing values explicit, and scaling returns a copy. Neither operation resolves
external recipe references over the network.

Unsigned fields are BigInt and cannot be passed directly to `JSON.stringify`.
Use RCPB bytes for recipe persistence; if an application needs a separate JSON
report, define its own explicit string conversion for those fields.
