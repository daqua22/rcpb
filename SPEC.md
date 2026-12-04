# RCPB — Recipe Binary Format 1.0

Wire version: **1.0**. Specification status: **release candidate 1**.
SPDX-License-Identifier: CC-BY-4.0
Copyright 2026 Daniil Kozar. License applied: 2026-12-04.
Attribution: Daniil Kozar and RCPB specification contributors; see NOTICE and GOVERNANCE.md.

The words MUST, MUST NOT, SHOULD, and MAY are normative. All numbers below are
decimal unless prefixed `0x`. All offsets are zero-based byte offsets.

## 1. Purpose and scope

RCPB stores one root recipe, optional embedded recipes, and optional descriptive
data in a portable, offline binary file. It is independent of any application,
programming language, database, network service, or company. This is not a JSON,
ZIP, SQLite, or executable container. The registered extension in this project
is `.rcpb`; `application/vnd.rcpb` is a **proposed, unregistered** media type.

Implementations may be commercial or closed source. No project trademark license
or permission is needed to implement the format. No external standardization body
has approved this candidate. There is no v0.1 implementation in the initial repo.

## 2. Envelope and byte order

Every multibyte integer is unsigned little-endian unless explicitly signed. There
is no padding or alignment anywhere, including between sections, records, or
fields. Files contain exactly their declared bytes, with no trailing bytes.

### File header (exactly 40 bytes)

| Offset | Size | Field | Constraint |
|---:|---:|---|---|
| 0 | 4 | magic | ASCII `RCPB`, hex `52 43 50 42` |
| 4 | 1 | major | 1 |
| 5 | 1 | minor | 0 for this specification |
| 6 | 2 | header length | 40 |
| 8 | 8 | total file length | includes header and all section headers |
| 16 | 4 | section count | at least 4 |
| 20 | 4 | flags | zero |
| 24 | 8 | reserved | zero |
| 32 | 4 | body CRC-32 | CRC of all bytes from offset 40 to EOF |
| 36 | 4 | header CRC-32 | CRC of bytes at offsets 0 through 35 inclusive |

CRC is CRC-32/ISO-HDLC: reflected polynomial `0xEDB88320`, initial register
`0xFFFFFFFF`, final XOR `0xFFFFFFFF`. The check value for ASCII `123456789` is
`0xCBF43926`. CRC values are stored little-endian. CRC is corruption detection,
not authentication. All CRCs MUST be checked before a file is considered valid.

### Section header (exactly 24 bytes)

| Relative offset | Size | Field | Constraint |
|---:|---:|---|---|
| 0 | 4 | FourCC | four ASCII characters matching `[A-Z0-9]{4}` |
| 4 | 2 | schema version | 1 for all sections defined here |
| 6 | 2 | flags | bit 0 = required to understand; all other bits zero |
| 8 | 8 | payload length | excludes this header |
| 16 | 4 | payload CRC-32 | CRC of payload only |
| 20 | 4 | reserved | zero |
| 24 | payload length | payload | typed record for known schema 1 sections |

The first section starts at byte 40. Each next section starts immediately after
the previous payload. All FourCCs MUST be unique within one file, including
unknown sections. Section order is semantically irrelevant. Canonical writers use
the order in section 5, followed by preserved unknown sections in encounter order.

## 3. Primitive encodings

Text is strictly valid UTF-8, without BOM insertion, NUL terminator, or mandatory
Unicode normalization. Lengths count bytes, not characters. Invalid UTF-8 is an
error. Strings MAY contain Unicode including embedded NUL; identifier and enum
fields have narrower rules. Consumers MUST escape text for their output context.
For the non-whitespace constraints below, whitespace is exactly U+0009..U+000D,
U+001C..U+0020, U+0085, U+00A0, U+1680, U+2000..U+200A, U+2028, U+2029,
U+202F, U+205F and U+3000. At least one character outside that set is required.

| Kind byte | Name | Payload |
|---:|---|---|
| 1 | T (text) | UTF-8 bytes; length is in containing field header |
| 2 | U (unsigned) | exactly 8 bytes, unsigned 64-bit integer |
| 3 | D (decimal) | exactly 9 bytes: signed 64-bit two's-complement coefficient, then unsigned 8-bit scale |
| 4 | B (boolean) | exactly one byte, 0 or 1 |
| 5 | R (record) | record as below |
| 6 | TS (text list) | u32 count, then count repetitions of u32 byte length + UTF-8 bytes |
| 7 | RS (record list) | u32 count, then count repetitions of u32 byte length + record bytes |
| 8 | X (bytes) | opaque bytes |

A decimal means `coefficient * 10^(-scale)`. Scale MUST be 0..9. Coefficient
range is -9223372036854775808..9223372036854775807. Canonical encoding removes
decimal trailing zeros while scale > 0; zero MUST be coefficient 0, scale 0.
Readers MUST reject noncanonical decimals. `12.5` is coefficient 125, scale 1,
hex `7d 00 00 00 00 00 00 00 01`. No IEEE floating point, NaN, infinity, or
negative zero is encoded. Inputs exceeding this representation are errors; writers
MUST NOT round quantities silently. Ratios such as 1/3 must be deliberately
approximated by the author. Arithmetic intermediates need not use this wire type.

### Typed record

A record begins with a u32 field count. Each field has an 8-byte header followed
by exactly its payload length:

| Offset | Size | Field |
|---:|---:|---|
| 0 | 2 | field ID, 1..65535 |
| 2 | 1 | kind |
| 3 | 1 | flags: bit 0 required to understand, other bits zero |
| 4 | 4 | payload byte length |
| 8 | length | payload |

There is no field-level padding. Field IDs MUST be unique within a record;
canonical writers emit them in increasing order. Readers MUST accept any order.
All reference-writer fields have flags 0. Whether a field must be present is
specified by the schema below, independently of its required-to-understand flag.
A known field with the wrong kind is invalid. An unknown field with flags 0
MUST be skipped using its byte length, even if its kind is unknown. An unknown
field with bit 0 set MUST produce a compatibility error. Unknown optional fields
need not be preserved by an editor; the reference library drops them. This
differs from unknown optional **sections**, which the reference library preserves.
Reserved flags on any field are errors, including on unknown fields.
Primitive validation and text/image budgets apply to interpreted values; opaque
unknown optional content is bounded by its containing section and file limits.

Omission means the schema default, never null. There is no null kind. No bytes may
remain after a record, scalar, or list has been decoded. `!` in the following
tables denotes a field that MUST be present. `?` denotes an omitted value of None.
All other defaults are shown explicitly. Empty lists default to `[]`.

## 4. Shared records

Identifiers (`id`, ingredient IDs, recipe IDs, equipment IDs, media IDs) are
case-sensitive ASCII matching `[A-Za-z0-9][A-Za-z0-9._:-]{0,127}`. UUID strings
are recommended, but not required. Name fields MUST contain a non-whitespace
character.
The same non-whitespace rule applies to Step.description, Setting.key,
Setting.value, Checkpoint.instruction, Nutrient.source, SupplierReference.supplier
and Extension.media_type. Dates are UTC ASCII `YYYY-MM-DDTHH:MM:SSZ` with a valid
Gregorian date, no fractions or leap seconds. Dates are optional except cost effective dates.
Modification date MUST NOT precede creation date when both exist.

### Measurement

| ID | Field | Kind | Default |
|---:|---|---|---|
| 1 | quantity | D! | — |
| 2 | unit | T! | — |

Measurements MUST be positive except step temperatures (see STEP). Units are
case-sensitive and MUST come from section 7.

### Substitution

| ID | Field | Kind | Default |
|---:|---|---|---|
| 1 | name | T! | — |
| 2 | amount | R Measurement | ? |
| 3 | notes | T | empty |
| 4 | recipe_id | T identifier | ? |

Substitutions are alternatives, not additional consumed ingredients. They are
never included in default nutrition or automatically applied.

### Ingredient

| ID | Field | Kind | Default |
|---:|---|---|---|
| 1 | id | T! | — |
| 2 | name | T! | — |
| 3 | quantity | D! | — |
| 4 | unit | T! | — |
| 5 | notes | T | empty |
| 6 | group | T | empty |
| 7 | optional | B | false |
| 8 | substitutions | RS Substitution | [] |
| 9 | recipe_id | T identifier | ? |
| 10 | density_g_per_ml | D | ? |

Quantity and density MUST be positive. Ingredient units MUST be mass, volume,
count, serving, batch, or recipe units, never temperature units. IDs are unique
within each recipe. All listed ingredients, including optional ones, participate
in calculations at their listed amounts. To omit an optional ingredient, remove
it explicitly and update step references. A missing density MUST NOT be guessed.

### Step

| ID | Field | Kind | Default |
|---:|---|---|---|
| 1 | id | T! | — |
| 2 | description | T! | — |
| 3 | ingredient_ids | TS identifiers | [] |
| 4 | duration_seconds | U | ? |
| 5 | temperature | R Measurement | ? |
| 6 | equipment_ids | TS identifiers | [] |
| 7 | notes | T | empty |
| 8 | image_ids | TS identifiers | [] |

Steps are ordered by list position; IDs are unique within a recipe. Every
ingredient, equipment, and image reference MUST resolve in the same recipe.
Temperature units are `degC`, `degF`, or `K`. Temperatures MUST be at or above
absolute zero (-273.15 degC, -459.67 degF, 0 K). Durations are integral seconds.

### ServingSize

| ID | Field | Kind | Default |
|---:|---|---|---|
| 1 | name | T! | — |
| 2 | servings | D! | — |
| 3 | amount | R Measurement | ? |

`servings` is a positive number of base servings in this named portion, e.g.
`large = 1.5`. It is not the number of portions yielded by the recipe.

## 5. Sections and schemas

META, INGR, STEP, YILD are mandatory, exactly once, and MUST set required flag 1.
All remaining sections are optional; readers supporting their schema MUST decode
them even when the section required flag is 0. Empty INGR and STEP lists are
allowed for documentary recipes, but calculations for an ingredient-free recipe
are unavailable. All schemas here have version 1. Unless specified otherwise,
identifiers are scoped to the containing recipe and descriptive text defaults
to empty.

### META — recipe metadata (required)

| ID | Field | Kind | Default |
|---:|---|---|---|
| 1 | id | T! | — |
| 2 | name | T! | — |
| 3 | description | T | empty |
| 4 | author | T | empty |
| 5 | created_at | T date | ? |
| 6 | modified_at | T date | ? |
| 7 | category | T | empty |
| 8 | tags | TS | [] |
| 9 | cuisine | T | empty |
| 10 | prep_seconds | U | ? |
| 11 | cook_seconds | U | ? |
| 12 | difficulty | T | empty; otherwise easy, medium, hard |
| 13 | source | T | empty |
| 14 | attribution | T | empty |
| 15 | revision | U | 1; MUST be >=1 |

### INGR — ingredients (required)

Field 1: `items`, RS Ingredient, required. List order is presentation order.

### STEP — ordered instructions (required)

Field 1: `items`, RS Step, required.

### YILD — yield (required)

| ID | Field | Kind | Default |
|---:|---|---|---|
| 1 | servings | D! | —; positive |
| 2 | serving_size | R Measurement | ? |
| 3 | total_yield | R Measurement | ? |
| 4 | serving_options | RS ServingSize | [] |

Physical serving_size and total_yield are author declarations. No assumption is
made that mass equals volume, or that losses during cooking are zero. Total_yield
is used to calculate the fraction consumed of an embedded recipe.

### NUTR — nutrition (optional)

Field 1: `items`, RS NutritionPanel, required.

NutritionPanel:

| ID | Field | Kind | Default |
|---:|---|---|---|
| 1 | scope | T! | ingredient, recipe, or serving |
| 2 | basis_quantity | D! | positive |
| 3 | basis_unit | T! | see below |
| 4 | nutrients | RS Nutrient | [] |
| 5 | target_id | T | empty |

Ingredient scope requires a target_id resolving to an ingredient and a mass,
volume, count, serving, batch, or recipe basis unit. Recipe scope requires empty
target_id, basis_quantity 1 and basis_unit `recipe`. Serving scope requires empty
target_id, basis_quantity 1 and basis_unit `serving`. At most one panel exists for
each (scope, target_id). Empty nutrients means no known data, not zero nutrition.

Nutrient:

| ID | Field | Kind | Default |
|---:|---|---|---|
| 1 | id | T! | identifier described below |
| 2 | value | D! | nonnegative |
| 3 | unit | T! | kcal for energy; g, mg, or ug otherwise |
| 4 | source | T! | non-whitespace provenance description |
| 5 | method | T! | measured, manufacturer, or estimated |
| 6 | significant_digits | U | 3; range 1..9 |

Nutrient IDs match `[a-z][a-z0-9_.-]{0,63}` and are unique per panel. Core IDs:
`energy` (kcal), `protein`, `carbohydrate`, `fat`, `saturated_fat`, `trans_fat`,
`sugar`, `added_sugar`, `fiber`, `sodium`, `cholesterol`, `caffeine`, `vitamin_a`,
`vitamin_b1`, `vitamin_b2`, `vitamin_b3`, `vitamin_b5`, `vitamin_b6`, `vitamin_b7`,
`vitamin_b9`, `vitamin_b12`, `vitamin_c`, `vitamin_d`, `vitamin_e`, `vitamin_k`,
`calcium`, `iron`, `potassium`, `magnesium`, `phosphorus`, `zinc`, `selenium`,
`copper`, `manganese`, `iodine`. Other matching IDs MAY be stored. Cross-project
registration should be requested before publishing an interoperable new ID.
Units such as IU, percent daily value, kJ, and nutrient-specific chemical
equivalence are not in v1. Vitamin values represent author-specified mass of the
identified nutrient; authors must explain chemical equivalents in source text.

#### Calculation contract

For each requested nutrient and ingredient, convert ingredient amount into its
panel's basis unit, divide by basis_quantity, and multiply by the nutrient value.
Convert nutrient masses to the output unit and sum exact rational contributions.
Default output units: kcal for energy, mg for sodium/cholesterol/caffeine, ug for
vitamin_a/b7/b9/b12/d/k/selenium/iodine, g for macros and other IDs unless a caller
explicitly converts the result. Rounding happens once per reported total or
serving at the minimum of caller precision and all contributing significant_digits
(default caller precision 3), using round-half-even significant-digit rounding.
Per-serving results divide the **unrounded** total by YILD.servings; named portion
results additionally multiply by ServingSize.servings. No energy is inferred
from macros. No nutrient is inferred from an absent field.

If an ingredient panel lacks a requested nutrient and the ingredient references
a resolved embedded recipe, recursively calculate that recipe's nutrient total
and multiply by consumed quantity / child total_yield (or by amount for unit
`recipe`). A whole-recipe reference treats one `recipe` as the entire child yield.
Explicit ingredient nutrient data takes precedence over embedded calculation.
Missing yield or incompatible units make that contribution missing.

Each result MUST report `complete` (all ingredients known), `partial` (some
known), or `unavailable` (none known), with IDs/paths of missing ingredients.
A partial numeric value represents only the known subtotal. Empty recipes are
unavailable. Zero is known only when explicitly supplied. Stored recipe/serving
panels are declarations, independent of the calculation engine; they MUST NOT be
silently used as a fallback in recalculation because they may be stale. All
provenance and estimation methods remain available in stored panels.

### ALLR — allergen declarations (optional)

Field 1: `items`, RS Allergen, required.

Allergen fields: 1 name T!; 2 status T default `contains` (contains, may_contain,
free_from); 3 verification T default `declared` (declared, verified);
4 source T default empty; 5 ingredient_ids TS default []. Ingredient IDs resolve
locally. A verified entry MUST have non-whitespace source. `verified` is an author
claim about provenance, not a cryptographic or regulatory guarantee. Declarations
are not automatically inferred or propagated from nested recipes.

### MEDI — embedded images (optional)

Field 1: `items`, RS Media, required. Media: 1 id T!; 2 mime_type T!; 3 data X!;
4 caption T default empty. IDs are unique locally. Allowed media types are
`image/png`, `image/jpeg`, `image/webp`. Corresponding minimum signatures are
8-byte PNG signature, `ff d8 ff`, and `RIFF` at 0 plus `WEBP` at 8. Readers MUST
check these signatures and enforce byte limits; this is not full image validation.
Image decoding, pixel limits, and sanitization belong to a sandboxed consumer.
SVG, HTML, scripts, executables, external image loading, and automatic decompression
are not supported. The format stores original image bytes; it never executes them.

### EQPT — equipment (optional)

Field 1: `items`, RS Equipment, required. Equipment: 1 id T!; 2 name T!;
3 specification T default empty; 4 settings RS Setting default [].
Setting: 1 key T!; 2 value T!; 3 unit T default empty. Settings are descriptive
strings, never device commands. Equipment IDs are unique locally.

### REFS — references (optional)

Field 1: `items`, RS Reference, required. Reference: 1 id T!; 2 kind T! (recipe,
source); 3 title T default empty; 4 uri T default empty; 5 recipe_id T identifier
optional; 6 attribution T default empty. IDs are unique locally. Recipe kind
requires recipe_id. Unresolved recipe references are allowed and discoverable;
readers MUST NOT resolve them over a network automatically. URIs are inert text.

### VARI — variations (optional)

Field 1: `items`, RS Variation, required. Variation: 1 id T!; 2 name T!;
3 notes T default empty; 4 changes RS VariationChange default [].
VariationChange: 1 ingredient_id T!; 2 substitution R Substitution!.
Variation IDs are unique locally; change targets must resolve locally and be
unique per variation. Variations store proposed alternatives; v1 calculation does
not apply them automatically or infer nutrition for substituted ingredients.

### SUBR — embedded recipes (optional)

Field 1: `items`, RS EmbeddedRecipe, required. EmbeddedRecipe: field 1 data X!,
containing a **complete RCPB file**, including its own header, lengths and CRCs.
All embedded files must meet this specification and implementation resource
limits, including CRC verification. All recipe IDs throughout the embedding tree
MUST be globally unique. Ingredient recipe_id, substitution recipe_id, variation
substitution recipe_id, and REFS recipe_id resolve by that global ID index.
Unresolved IDs are allowed for non-self-contained recipes and MUST be reported
by tooling. A file is self-contained when every such ID resolves locally.

The graph of all resolved recipe references MUST be acyclic, including references
in substitutions, variations, and REFS. Embedding itself must also be a finite
tree. Embedded children cannot share the same recipe ID even if their bytes are
identical. Limits apply to embedding depth, reference traversal depth, total
recipe count, and aggregate bytes. Cross-file cyclic or unresolved references
MUST NOT trigger implicit file or network reads.

### PROF — professional kitchen data (optional)

| ID | Field | Kind | Default |
|---:|---|---|---|
| 1 | batch_size | R Measurement | ? |
| 2 | waste_percent | D | ?; 0..100 |
| 3 | yield_percent | D | ?; 0..100 |
| 4 | storage | T | empty |
| 5 | shelf_life_seconds | U | ? |
| 6 | safety | RS Checkpoint | [] |
| 7 | ingredient_costs | RS IngredientCost | [] |
| 8 | production_costs | RS ProductionCost | [] |
| 9 | production_notes | T | empty |
| 10 | suppliers | RS SupplierReference | [] |

Checkpoint: 1 name T!; 2 instruction T!; 3 verification T default declared
(declared, verified); 4 source T default empty (nonempty when verified).

IngredientCost: 1 ingredient_id T!; 2 price D! nonnegative; 3 currency T!;
4 basis R Measurement!; 5 effective_at T date!; 6 supplier T default empty;
7 source T default empty. Price is currency units per basis quantity/unit, NOT a
price for the current recipe ingredient quantity. Basis cannot be a temperature.

ProductionCost: 1 name T!; 2 amount D! nonnegative; 3 currency T!;
4 effective_at T date!. Amount is an author-declared cost for the whole batch.

SupplierReference: 1 ingredient_id T!; 2 supplier T!; 3 reference T default empty.
Ingredient IDs resolve locally. Currency is three uppercase ASCII letters, used
as an author-declared ISO 4217-style code; the format does not maintain a live
currency registry or imply exchange rates. No currencies are summed or converted
automatically. Storage/shelf-life/safety text is an author declaration and never
an executable instruction or a certification of safety.

### EXTN — extension metadata (optional)

Field 1: `items`, RS Extension, required. Extension: 1 namespace T!;
2 version U! >=1; 3 media_type T!; 4 data X!. Namespaces are case-sensitive nonempty
strings of visible ASCII U+0021..U+007E, containing at least one `.` or `:`.
Reverse-domain names or absolute URI identifiers controlled by the author are
recommended; syntax checking does not assert ownership or perform URI resolution.
Namespaces MUST be unique locally. Reserved `example.org` namespaces MAY be used
in explicitly identified fixtures without implying domain ownership.
Extension bytes are opaque, not executed or
fetched. This format itself never uses JSON as its internal representation.

## 6. Validation, limits, errors, and canonical writing

Readers MUST check structural lengths before slicing, iterating, recursing, or
allocating based on file data. Counts MUST be bounded both by configured limits
and by the minimum bytes remaining. A truncated header, payload, list, field,
invalid scalar size, duplicate section/field/ID, dangling local reference,
overflow, reserved bit, noncanonical decimal, invalid date, impossible temperature,
or schema violation is a validation error. Unknown required semantics or major
version is a compatibility error. A configured limit violation is a limit error;
it is not proof that a file is globally invalid. I/O errors are separate.

The reference default profile is:

| Resource | Limit |
|---|---:|
| Single file (including embedded envelope) | 64 MiB |
| Aggregate root and embedded file lengths | 128 MiB |
| Single section payload | 32 MiB |
| Section count per file | 64 |
| Text byte length | 1 MiB |
| Fields per record | 128 |
| Items per list | 10,000 |
| Record nesting depth (root record = 0) | 16 |
| Embedded depth (root = 0) | 8 |
| Longest resolved reference path (edges) | 32 |
| Total embedded + root recipes | 256 |
| Single image | 8 MiB |
| Aggregate image bytes in all recipes | 32 MiB |
| Nutrition rational numerator or denominator | 4096 bits |
| Ingredient visits during one calculation call | 1,000,000 |
| Materialized missing-nutrition paths per call | 10,000 |

Calculation limits apply to normalized nutrient contributions, running totals and
unrounded report values. Ingredient visits are counted once for each processed
(recipe, nutrient, ingredient); cached child results avoid repeated child visits.
Missing paths count each construction, including prefix copies from child results,
across all requested nutrients and intermediate cached results. These budgets
prevent rational-denominator growth and exponentially expanding reports from
small shared graphs. Exceeding a budget raises a limit error; it MUST NOT be
silently reported as zero or as a complete result. Model/file validity is separate
from the resources needed to calculate a particular report.

All limits MUST be positive integers and MAY be lowered or raised by an explicit
caller configuration. Configuration is not serialized. Implementations SHOULD
publish equivalent profiles and their exception types. Path readers must read
at most max_file_bytes+1 before rejecting, regardless of header claims. Limits
apply equally to writers. The reference implementation validates against its
own bounded decoder before returning serialized bytes. No reader should decode
images, follow URIs, import code, or perform network access while parsing.

Canonical writers emit header 40, major 1, retained minor, zero reserved fields,
all required sections, nonempty optional sections (and explicitly required empty
sections; PROF if present), schema
version 1, field flags 0, all non-None known fields including defaults, canonical
decimals, stable section/field order, and all CRCs. Semantic equivalence does not
imply byte equality (different valid ordering or omitted default fields is allowed).
An author MAY explicitly require a supported advanced section using its required
flag; editors MUST preserve that requirement. Such sections MUST be emitted even
if their list is empty. The Python model exposes these flags as `required_sections`,
a set of optional FourCCs; core requirements are implicit. Required PROF must have
a professional record. Unknown required sections still cause compatibility errors.

## 7. Units, conversion, and scaling

The v1 unit registry is closed. Custom units require a future registered extension.
Exact factors relative to a base unit:

| Dimension | Unit | Base-unit factor |
|---|---|---|
| mass (g) | ug, mg, g, kg | 0.000001, 0.001, 1, 1000 |
| mass (g) | oz, lb | 28.349523125, 453.59237 |
| volume (ml) | ml, l | 1, 1000 |
| volume (ml) | tsp_us, tbsp_us, fl_oz_us | 4.92892159375, 14.78676478125, 29.5735295625 |
| volume (ml) | cup_us, pt_us, qt_us, gal_us | 236.5882365, 473.176473, 946.352946, 3785.411784 |
| count | count | 1 |
| servings | serving | 1 |
| batches | batch | 1 |
| whole recipe | recipe | 1 |
| temperature | degC, degF, K | C = (F - 32)*5/9; C = K - 273.15 |

US units are US liquid customary, never imperial or US dry units. Ingredient
density in g/ml permits mass/volume conversion for that ingredient only. Count,
serving, batch and recipe are distinct dimensions. No implicit conversions
between them exist. Nested-recipe whole-yield fractions are the explicit exception
for `recipe` described above. Temperature conversion is affine, never a scaling
of ingredient amounts. Conversion APIs MAY return a rounded decimal when callers
explicitly choose decimal places; the reference public helper defaults to 9
places, half-even. Nutrition uses exact rational conversions internally.

Scaling requires a positive finite decimal factor. Multiply ingredient quantities,
servings, total_yield, and PROF.batch_size by the factor using exact arithmetic.
Retain physical serving_size, serving options, nutrition ingredient bases, price
bases, temperatures, times, equipment, densities, and embedded recipes. Embedded
recipe consumption quantities scale; their original definitions do not. Drop
declared recipe/serving nutrition panels and whole-batch production costs because
they require a fresh declaration. Increment root revision; preserve dates as
authored (no fabricated modification timestamp). If any scaled quantity or
revision is unrepresentable, fail atomically. Never mutate the input recipe.

## 8. Compatibility and registration

A v1 reader MUST reject major !=1. It MUST accept higher minor versions if the
envelope is unchanged and all required semantics are understood. Minor revisions
may add optional fields, sections, or registered identifiers; they cannot change
existing definitions, remove requirements, or alter the envelope. Existing unit
semantics cannot change. Unsupported section schema version is treated exactly
like an unknown section: reject if required, preserve if optional. Missing core
sections are errors even if an unsupported optional section reuses their FourCC.

Unrecognized optional sections MUST be skipped safely. Editors SHOULD preserve
their FourCC, version, flags, and exact payload bytes. The reference reader and
writer do so, retaining input minor version and recomputing CRCs. Preservation
does not assert that opaque content remains semantically current after an edit.
Applications should disclose that limitation. Newer field data inside known
sections is skipped but not retained; consumers needing lossless future-field
editing must retain original file bytes or implement field preservation.

FourCCs beginning `X` are private experimental codes. Other codes are reserved
for registration by project maintainers in `docs/REGISTRY.md`. Registration must
include a public byte schema, version, license, resource limits, and compatibility
rules. EXTN namespaces do not require central approval but must avoid impersonation.
No v1.0 field or section requires executable code or a remote service to decode.

## 9. Hex and conformance vectors

An empty record is `00 00 00 00`. A record containing field 1, text `Tea`, is:

```text
01 00 00 00                  # one field
01 00 01 00 03 00 00 00      # ID 1, text, flags 0, length 3
54 65 61                     # UTF-8 Tea
```

The same field as decimal 12.5 has header
`01 00 03 00 09 00 00 00` and payload `7d 00 00 00 00 00 00 00 01`.
See `tests/golden/minimal.hex`, `minimal.rcpb`, and `SHA256SUMS` for a complete,
deterministic file vector, including CRCs. `docs/GOLDEN.md` describes its semantic
content. Golden bytes are checked into version control, never rewritten by tests.

A conforming reader validates the envelope, checksums, schemas, numeric and
reference constraints and handles optional/required unknowns as specified. A
conforming writer emits all required information and valid checksums. A full
reference-profile implementation also provides calculation and scaling behavior
specified here. A minimal format reader may expose stored nutrition without
implementing calculation, and must describe that capability honestly.

## 10. Future work and stability gate

No compression, digital signatures, encryption, multilingual parallel text,
automatic allergen propagation, density lookup, food-composition databases,
currency conversion, or regulatory nutrient-label generation is defined in v1.
These need separately specified optional sections or a new major version if they
change the envelope. Encryption must not be presented as ordinary readable core
content. Signatures need canonicalization and explicit signed-byte boundaries.
Interoperability with schema.org Recipe, MealMaster and other formats needs
documented mappings and loss reports. Swift, TypeScript, Rust/C++, and Java readers
should use the golden vectors and explicit u64/i64 handling (e.g. BigInt on JS).

Before declaring this candidate stable: independent reader interoperability,
external format/security review, sustained fuzzing, maintainer identity/contact
completion, and review/freeze of the registries and golden vectors are required.
