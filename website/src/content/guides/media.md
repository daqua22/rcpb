---
title: "Embedded media"
description: "Store images as bounded binary assets and render them safely."
group: "Specification"
order: 40
---

`MEDI` stores image records with a local ID, MIME type, original bytes and optional
caption. Supported types are `image/png`, `image/jpeg` and `image/webp`.
Instructions can reference those IDs through `image_ids`.

The codec checks minimum signatures and byte limits. This is not a complete image
validation or decoding service. SVG, HTML, scripts and external image loading are
not supported by the format.

## Reader limits

The default profile permits at most 8 MiB per image and 32 MiB of image data across
the root recipe and all embedded children. Section and file limits apply as well.
The browser editor must check an attachment's size and accepted type before
retaining it, then validate the resulting recipe before export.

## Browser rendering

Create a Blob with the validated MIME type and display it through an image element.
Keep recipe text and captions in escaped text bindings. Revoke object URLs when
the image or document is replaced.

Compressed byte length does not bound decoded pixel memory. A consuming
application must separately limit image dimensions and handle decoding failures.
Do not treat a valid PNG signature as proof that its entire payload is safe or
that it will decode successfully.

The example latte includes an original one-pixel swatch to exercise the media
section. It is a test asset, not a photograph of the drink. Existing fixture and
third-party attribution are described in the repository's
[example notes](https://github.com/daqua22/rcpb/blob/main/examples/README.md).

See [MEDI in the canonical schemas](/docs/specification/#5-sections-and-schemas)
and the [security guide](/docs/security/).
