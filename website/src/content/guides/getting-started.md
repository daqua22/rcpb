---
title: "Getting started"
description: "Open a real recipe file, then create and export your own."
group: "Start"
order: 1
---

RCPB stores structured recipes in a native binary file with the extension `.rcpb`.
Ingredients, instructions, exact quantities and optional nutrition travel together.
A file can also contain images and the sub-recipes it references.

The current wire format is **1.0**, a release candidate. The reference libraries are
Python `1.0.0rc1` and TypeScript `1.0.0-rc.1`. These are package versions; the bytes
in both use the same wire version.

## Open a file

1. Download the [milk example](/downloads/examples/milk-nutrition-allergens.rcpb).
2. Open the [viewer](/viewer/) and choose the downloaded file.
3. Review its ingredients, stored nutrition, calculated totals and validation result.
4. Open the [editor](/editor/), import the file, make a change and download the result.

The [examples gallery](/examples/) includes a latte with embedded espresso and
syrup definitions, plus examples using US and metric units. These are real binary
files validated by the reference implementation.

Imported files are processed locally in your browser. Their contents are not
uploaded, and an account is not required. Loading the website and downloading
public examples still uses the network.

## Use a library

Start with the [Python guide](/docs/python/) or the [TypeScript guide](/docs/typescript/).
The TypeScript package is available from source and as a
[downloadable tarball](/downloads/rcpb-codec.tgz); it has not been published to npm.

Library operations work offline. An existing recipe app needs an RCPB reader and
writer before it can open or export these files. Renaming another file's extension
does not convert it.

Read the [canonical specification](/docs/specification/) to implement the format
independently, or download [SPEC.md](/downloads/SPEC.md).
