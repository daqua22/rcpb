---
title: "Browser integration"
description: "Read local files and download edited binary recipes without uploading them."
group: "Developers"
order: 30
---

Use the TypeScript codec in a client-side module. File selection, decoding,
calculation and export do not require an API endpoint.

## Read a selected file

```ts
import { readRCPB } from "@rcpb/codec";

async function openFile(file: File) {
  if (file.size > 64 * 1024 * 1024) {
    throw new Error("This file exceeds the default 64 MiB limit.");
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  return readRCPB(bytes);
}
```

Check `File.size` before allocating its array buffer. The codec still validates
the file's own declared lengths, checksums and configured resource limits. The
extension and input control's `accept` attribute are not validation.

For drag and drop, prevent the browser's default drop navigation and pass the
selected `File` through the same path. Show expected codec errors in the page;
do not log private file contents to console output or telemetry.

## Download an edited recipe

```ts
import { writeRCPB, type Recipe } from "@rcpb/codec";

function downloadRecipe(recipe: Recipe) {
  const bytes = writeRCPB(recipe);
  const blob = new Blob([new Uint8Array(bytes)], {
    type: "application/octet-stream",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "recipe.rcpb";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
```

Call the download function from a user action. Keep imported wire metadata when
changing values, and disclose unsupported opaque content before export.

Render recipe text with `textContent` or a framework's escaped text bindings.
Treat source URIs as inert text unless the user explicitly opens an allowed
http/https link. Images need their own decoding limits; see [media](/docs/media/).

The official [viewer](/viewer/) and [editor](/editor/) process imported recipes
locally. The SDK itself performs no network requests.

## Limits in the official browser tools

The SDK sample above uses the default profile. The hosted viewer and editor use
a lower profile, shared in `website/src/lib/browser-limits.ts`:

| Resource | Browser limit |
| --- | --- |
| Input or exported file | 16 MiB |
| Aggregate decoded file bytes | 32 MiB |
| Section payload | 12 MiB |
| Single text field | 256 KiB |
| Items per list | 1,000 |
| Recipe nodes | 64 |
| Single embedded image | 4 MiB |
| Combined embedded image bytes | 12 MiB |
| Nutrition arithmetic operations | 100,000 |
| Missing nutrition paths | 2,000 |
| Worker request | 8 seconds, then terminate |
| Image preview | 16 million pixels combined; 8,192 per side |

Other parser limits inherit the SDK defaults. The pixel budget is an application
rendering guard, separate from the binary reader. Unsupported image previews
retain the original bytes. Animation is not previewed. The tools keep no local
or session storage and send no recipe contents over the network. Explicit example
selection fetches only a bundled public file; fonts and scripts are self-hosted.

Embedded recipe definitions and advanced records can be inspected and are retained
when editing the root recipe. Their fields do not have dedicated form editors.
Removal of a referenced record or unknown record data is blocked. Calculation
limits can make nutrition unavailable while a structurally valid file remains
readable. The current browser tools calculate totals for the root graph; use the
SDK to calculate an embedded recipe with its required definitions.
