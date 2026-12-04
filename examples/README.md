# Binary examples and data provenance

Original recipe formulations and original 1x1 swatch data: CC0-1.0.
This explanatory document: CC-BY-4.0. No manufacturer image is distributed.

| File | Features |
|---|---|
| vanilla-latte.rcpb | UTF-8 metadata, milk nutrition, allergen, equipment, swatch, substitutions, variation, extension, named portions |
| espresso.rcpb | Mass/volume inputs, timed step, equipment |
| vanilla-syrup.rcpb | Exact mass yield, sugar nutrition, serving size |
| chocolate-chip-cookies.rcpb | US and metric units, count, temperature, allergens, professional costs/suppliers |
| latte-with-subrecipe.rcpb | Self-contained espresso and syrup definitions; nested nutrition contributions |
| milk-nutrition-allergens.rcpb | One complete manufacturer-labeled ingredient portion and milk declaration |

Nutrition facts accessed **2026-12-04**. The parser and generator do not fetch them:

- [Organic Valley whole milk](https://www.organicvalley.coop/products/whole-milk),
  **Gallon UPC 093966007428**, basis 240 ml. Stored facts: energy 150 kcal;
  protein 8 g; carbohydrate 12 g; fat 8 g; saturated fat 5 g; trans fat 0 g;
  total sugar 11 g; added sugar 0 g; fiber 0 g; sodium 120 mg; cholesterol 30 mg;
  vitamin D 2.6 ug; calcium 280 mg; iron 0.1 mg; potassium 350 mg; vitamin A 70 ug.
  Other package sizes on the page differ; this example deliberately selects the
  gallon label. These values apply to this product, not to arbitrary whole milk.
- [Domino/ASR manufacturer sell sheet, item 400368](https://data.attribytes.com/products/sell_sheet/by_division_and_product/merchants-grocery-company/17405.pdf),
  4 lb granulated sugar, basis 8 g: energy 30 kcal; carbohydrate and total sugar
  8 g each; fat, protein and sodium 0 in their displayed units. Added sugar is
  omitted because published source presentations differ. Manufacturer product
  page: [Granulated Sugar](https://www.dominosugar.com/products/granulated-sugar).

Facts are marked `manufacturer`, not measured by this project. Reporting precision
is capped conservatively by the displayed digits. Missing nutrients and other
ingredients (including water/extract/coffee/chocolate) are left missing, even when
a consumer might expect a zero. Latte, syrup and cookie results are therefore
partial, or unavailable for specific nutrients. An embedded recipe does not make
missing data complete. Nothing derives espresso nutrition from dry coffee.

Only the milk-only example has complete coverage of all its stored nutrient IDs.
The latte's swatch is a test asset, not a food photograph. Recipe quantities and
target yields are illustrative original formulations, not tested culinary claims.
Costs and supplier placeholders are demonstration inputs, not market quotations.
Allergen fields are author declarations, not verified certification or automatic
allergen analysis of every ingredient. Check actual product labels for real use.

To intentionally regenerate deterministic bytes after a reviewed change:
`rcpb examples --output-dir examples --force`. Tests compare the checked-in files
with current generation and validate them; they never rewrite them.
