// Copyright 2026 Daniil Kozar. SPDX-License-Identifier: Apache-2.0
// This registry is transcribed from SPEC.md field tables, not Python source or a runtime bridge.
export type DataRecord = Record<string, unknown>;
export type Kind = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export interface Field {
  id: number;
  name: string;
  kind: Kind;
  required: boolean;
  child?: string;
}
export interface Schema {
  name: string;
  fields: readonly Field[];
  defaults: () => DataRecord;
}
const f = (
  id: number,
  name: string,
  kind: Kind,
  required = false,
  child?: string,
): Field =>
  child ? { id, name, kind, required, child } : { id, name, kind, required };
const s = (
  name: string,
  fields: Field[],
  defaults: () => DataRecord = () => ({}),
): Schema => ({ name, fields, defaults });
export const SCHEMAS: Record<string, Schema> = {
  Measurement: s("Measurement", [
    f(1, "quantity", 3, true),
    f(2, "unit", 1, true),
  ]),
  Substitution: s(
    "Substitution",
    [
      f(1, "name", 1, true),
      f(2, "amount", 5, false, "Measurement"),
      f(3, "notes", 1),
      f(4, "recipe_id", 1),
    ],
    () => ({ amount: null, notes: "", recipe_id: null }),
  ),
  Ingredient: s(
    "Ingredient",
    [
      f(1, "id", 1, true),
      f(2, "name", 1, true),
      f(3, "quantity", 3, true),
      f(4, "unit", 1, true),
      f(5, "notes", 1),
      f(6, "group", 1),
      f(7, "optional", 4),
      f(8, "substitutions", 7, false, "Substitution"),
      f(9, "recipe_id", 1),
      f(10, "density_g_per_ml", 3),
    ],
    () => ({
      notes: "",
      group: "",
      optional: false,
      substitutions: [],
      recipe_id: null,
      density_g_per_ml: null,
    }),
  ),
  Step: s(
    "Step",
    [
      f(1, "id", 1, true),
      f(2, "description", 1, true),
      f(3, "ingredient_ids", 6),
      f(4, "duration_seconds", 2),
      f(5, "temperature", 5, false, "Measurement"),
      f(6, "equipment_ids", 6),
      f(7, "notes", 1),
      f(8, "image_ids", 6),
    ],
    () => ({
      ingredient_ids: [],
      duration_seconds: null,
      temperature: null,
      equipment_ids: [],
      notes: "",
      image_ids: [],
    }),
  ),
  ServingSize: s(
    "ServingSize",
    [
      f(1, "name", 1, true),
      f(2, "servings", 3, true),
      f(3, "amount", 5, false, "Measurement"),
    ],
    () => ({ amount: null }),
  ),
  META: s(
    "META",
    [
      f(1, "id", 1, true),
      f(2, "name", 1, true),
      f(3, "description", 1),
      f(4, "author", 1),
      f(5, "created_at", 1),
      f(6, "modified_at", 1),
      f(7, "category", 1),
      f(8, "tags", 6),
      f(9, "cuisine", 1),
      f(10, "prep_seconds", 2),
      f(11, "cook_seconds", 2),
      f(12, "difficulty", 1),
      f(13, "source", 1),
      f(14, "attribution", 1),
      f(15, "revision", 2),
    ],
    () => ({
      description: "",
      author: "",
      created_at: null,
      modified_at: null,
      category: "",
      tags: [],
      cuisine: "",
      prep_seconds: null,
      cook_seconds: null,
      difficulty: "",
      source: "",
      attribution: "",
      revision: 1n,
    }),
  ),
  YILD: s(
    "YILD",
    [
      f(1, "servings", 3, true),
      f(2, "serving_size", 5, false, "Measurement"),
      f(3, "total_yield", 5, false, "Measurement"),
      f(4, "serving_options", 7, false, "ServingSize"),
    ],
    () => ({ serving_size: null, total_yield: null, serving_options: [] }),
  ),
  NutritionPanel: s(
    "NutritionPanel",
    [
      f(1, "scope", 1, true),
      f(2, "basis_quantity", 3, true),
      f(3, "basis_unit", 1, true),
      f(4, "nutrients", 7, false, "Nutrient"),
      f(5, "target_id", 1),
    ],
    () => ({ nutrients: [], target_id: "" }),
  ),
  Nutrient: s(
    "Nutrient",
    [
      f(1, "id", 1, true),
      f(2, "value", 3, true),
      f(3, "unit", 1, true),
      f(4, "source", 1, true),
      f(5, "method", 1, true),
      f(6, "significant_digits", 2),
    ],
    () => ({ significant_digits: 3n }),
  ),
  Allergen: s(
    "Allergen",
    [
      f(1, "name", 1, true),
      f(2, "status", 1),
      f(3, "verification", 1),
      f(4, "source", 1),
      f(5, "ingredient_ids", 6),
    ],
    () => ({
      status: "contains",
      verification: "declared",
      source: "",
      ingredient_ids: [],
    }),
  ),
  Media: s(
    "Media",
    [
      f(1, "id", 1, true),
      f(2, "mime_type", 1, true),
      f(3, "data", 8, true),
      f(4, "caption", 1),
    ],
    () => ({ caption: "" }),
  ),
  Setting: s(
    "Setting",
    [f(1, "key", 1, true), f(2, "value", 1, true), f(3, "unit", 1)],
    () => ({ unit: "" }),
  ),
  Equipment: s(
    "Equipment",
    [
      f(1, "id", 1, true),
      f(2, "name", 1, true),
      f(3, "specification", 1),
      f(4, "settings", 7, false, "Setting"),
    ],
    () => ({ specification: "", settings: [] }),
  ),
  Reference: s(
    "Reference",
    [
      f(1, "id", 1, true),
      f(2, "kind", 1, true),
      f(3, "title", 1),
      f(4, "uri", 1),
      f(5, "recipe_id", 1),
      f(6, "attribution", 1),
    ],
    () => ({ title: "", uri: "", recipe_id: null, attribution: "" }),
  ),
  VariationChange: s("VariationChange", [
    f(1, "ingredient_id", 1, true),
    f(2, "substitution", 5, true, "Substitution"),
  ]),
  Variation: s(
    "Variation",
    [
      f(1, "id", 1, true),
      f(2, "name", 1, true),
      f(3, "notes", 1),
      f(4, "changes", 7, false, "VariationChange"),
    ],
    () => ({ notes: "", changes: [] }),
  ),
  Embedded: s("Embedded", [f(1, "data", 8, true)]),
  Checkpoint: s(
    "Checkpoint",
    [
      f(1, "name", 1, true),
      f(2, "instruction", 1, true),
      f(3, "verification", 1),
      f(4, "source", 1),
    ],
    () => ({ verification: "declared", source: "" }),
  ),
  IngredientCost: s(
    "IngredientCost",
    [
      f(1, "ingredient_id", 1, true),
      f(2, "price", 3, true),
      f(3, "currency", 1, true),
      f(4, "basis", 5, true, "Measurement"),
      f(5, "effective_at", 1, true),
      f(6, "supplier", 1),
      f(7, "source", 1),
    ],
    () => ({ supplier: "", source: "" }),
  ),
  ProductionCost: s("ProductionCost", [
    f(1, "name", 1, true),
    f(2, "amount", 3, true),
    f(3, "currency", 1, true),
    f(4, "effective_at", 1, true),
  ]),
  SupplierReference: s(
    "SupplierReference",
    [
      f(1, "ingredient_id", 1, true),
      f(2, "supplier", 1, true),
      f(3, "reference", 1),
    ],
    () => ({ reference: "" }),
  ),
  Professional: s(
    "Professional",
    [
      f(1, "batch_size", 5, false, "Measurement"),
      f(2, "waste_percent", 3),
      f(3, "yield_percent", 3),
      f(4, "storage", 1),
      f(5, "shelf_life_seconds", 2),
      f(6, "safety", 7, false, "Checkpoint"),
      f(7, "ingredient_costs", 7, false, "IngredientCost"),
      f(8, "production_costs", 7, false, "ProductionCost"),
      f(9, "production_notes", 1),
      f(10, "suppliers", 7, false, "SupplierReference"),
    ],
    () => ({
      batch_size: null,
      waste_percent: null,
      yield_percent: null,
      storage: "",
      shelf_life_seconds: null,
      safety: [],
      ingredient_costs: [],
      production_costs: [],
      production_notes: "",
      suppliers: [],
    }),
  ),
  Extension: s("Extension", [
    f(1, "namespace", 1, true),
    f(2, "version", 2, true),
    f(3, "media_type", 1, true),
    f(4, "data", 8, true),
  ]),
};
export const SECTIONS: ReadonlyArray<{
  code: string;
  attribute: string;
  child: string;
  direct?: boolean;
}> = [
  { code: "META", attribute: "", child: "META", direct: true },
  { code: "INGR", attribute: "ingredients", child: "Ingredient" },
  { code: "STEP", attribute: "steps", child: "Step" },
  { code: "YILD", attribute: "", child: "YILD", direct: true },
  { code: "NUTR", attribute: "nutrition", child: "NutritionPanel" },
  { code: "ALLR", attribute: "allergens", child: "Allergen" },
  { code: "MEDI", attribute: "media", child: "Media" },
  { code: "EQPT", attribute: "equipment", child: "Equipment" },
  { code: "REFS", attribute: "references", child: "Reference" },
  { code: "VARI", attribute: "variations", child: "Variation" },
  { code: "SUBR", attribute: "subrecipes", child: "Embedded" },
  {
    code: "PROF",
    attribute: "professional",
    child: "Professional",
    direct: true,
  },
  { code: "EXTN", attribute: "extensions", child: "Extension" },
];
export const REQUIRED = new Set(["META", "INGR", "STEP", "YILD"]);
export function getSchema(name: string): Schema {
  const result = SCHEMAS[name];
  if (!result) throw new Error(`Unregistered schema ${name}`);
  return result;
}
export function listSchema(child: string): Schema {
  return s("List", [f(1, "items", 7, true, child)]);
}
