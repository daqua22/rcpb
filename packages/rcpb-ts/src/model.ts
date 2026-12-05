// Copyright 2026 Daniil Kozar. SPDX-License-Identifier: Apache-2.0
import { normalizeDecimal } from "./numbers.js";
export type Unit =
  | "ug"
  | "mg"
  | "g"
  | "kg"
  | "oz"
  | "lb"
  | "ml"
  | "l"
  | "tsp_us"
  | "tbsp_us"
  | "fl_oz_us"
  | "cup_us"
  | "pt_us"
  | "qt_us"
  | "gal_us"
  | "count"
  | "serving"
  | "batch"
  | "recipe"
  | "degC"
  | "degF"
  | "K";
export interface UnknownField {
  id: number;
  kind: number;
  flags: number;
  payload: Uint8Array;
}
export interface RecordState {
  unknown_fields: UnknownField[];
  field_flags: Record<number, number>;
}
export interface Preserved {
  wire?: RecordState;
}
export interface Measurement extends Preserved {
  quantity: string;
  unit: Unit;
}
export interface Substitution extends Preserved {
  name: string;
  amount: Measurement | null;
  notes: string;
  recipe_id: string | null;
}
export interface Ingredient extends Preserved {
  id: string;
  name: string;
  quantity: string;
  unit: Unit;
  notes: string;
  group: string;
  optional: boolean;
  substitutions: Substitution[];
  recipe_id: string | null;
  density_g_per_ml: string | null;
}
export interface Step extends Preserved {
  id: string;
  description: string;
  ingredient_ids: string[];
  duration_seconds: bigint | null;
  temperature: Measurement | null;
  equipment_ids: string[];
  notes: string;
  image_ids: string[];
}
export interface ServingSize extends Preserved {
  name: string;
  servings: string;
  amount: Measurement | null;
}
export interface Nutrient extends Preserved {
  id: string;
  value: string;
  unit: "kcal" | "g" | "mg" | "ug";
  source: string;
  method: "measured" | "manufacturer" | "estimated";
  significant_digits: bigint;
}
export interface NutritionPanel extends Preserved {
  scope: "ingredient" | "recipe" | "serving";
  basis_quantity: string;
  basis_unit: Unit;
  nutrients: Nutrient[];
  target_id: string;
}
export interface Allergen extends Preserved {
  name: string;
  status: "contains" | "may_contain" | "free_from";
  verification: "declared" | "verified";
  source: string;
  ingredient_ids: string[];
}
export interface Media extends Preserved {
  id: string;
  mime_type: "image/png" | "image/jpeg" | "image/webp";
  data: Uint8Array;
  caption: string;
}
export interface Setting extends Preserved {
  key: string;
  value: string;
  unit: string;
}
export interface Equipment extends Preserved {
  id: string;
  name: string;
  specification: string;
  settings: Setting[];
}
export interface Reference extends Preserved {
  id: string;
  kind: "recipe" | "source";
  title: string;
  uri: string;
  recipe_id: string | null;
  attribution: string;
}
export interface VariationChange extends Preserved {
  ingredient_id: string;
  substitution: Substitution;
}
export interface Variation extends Preserved {
  id: string;
  name: string;
  notes: string;
  changes: VariationChange[];
}
export interface Checkpoint extends Preserved {
  name: string;
  instruction: string;
  verification: "declared" | "verified";
  source: string;
}
export interface IngredientCost extends Preserved {
  ingredient_id: string;
  price: string;
  currency: string;
  basis: Measurement;
  effective_at: string;
  supplier: string;
  source: string;
}
export interface ProductionCost extends Preserved {
  name: string;
  amount: string;
  currency: string;
  effective_at: string;
}
export interface SupplierReference extends Preserved {
  ingredient_id: string;
  supplier: string;
  reference: string;
}
export interface Professional extends Preserved {
  batch_size: Measurement | null;
  waste_percent: string | null;
  yield_percent: string | null;
  storage: string;
  shelf_life_seconds: bigint | null;
  safety: Checkpoint[];
  ingredient_costs: IngredientCost[];
  production_costs: ProductionCost[];
  production_notes: string;
  suppliers: SupplierReference[];
}
export interface Extension extends Preserved {
  namespace: string;
  version: bigint;
  media_type: string;
  data: Uint8Array;
}
export interface UnknownSection {
  code: string;
  version: number;
  required: boolean;
  payload: Uint8Array;
}
export interface Recipe {
  id: string;
  name: string;
  description: string;
  author: string;
  created_at: string | null;
  modified_at: string | null;
  category: string;
  tags: string[];
  cuisine: string;
  prep_seconds: bigint | null;
  cook_seconds: bigint | null;
  difficulty: "" | "easy" | "medium" | "hard";
  source: string;
  attribution: string;
  revision: bigint;
  servings: string;
  ingredients: Ingredient[];
  steps: Step[];
  serving_size: Measurement | null;
  total_yield: Measurement | null;
  serving_options: ServingSize[];
  nutrition: NutritionPanel[];
  allergens: Allergen[];
  media: Media[];
  equipment: Equipment[];
  references: Reference[];
  variations: Variation[];
  subrecipes: Recipe[];
  professional: Professional | null;
  extensions: Extension[];
  unknown_sections: UnknownSection[];
  required_sections: string[];
  format_minor: number;
  section_records: Record<string, RecordState>;
  embedding_wire?: RecordState;
}
export function newId(): string {
  return globalThis.crypto.randomUUID();
}
function defined<T extends object>(input: T): T {
  return Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== undefined),
  ) as T;
}
export function createRecipe(
  input: Pick<Recipe, "name"> & Partial<Recipe>,
): Recipe {
  return {
    id: input.id ?? newId(),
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
    ingredients: [],
    steps: [],
    serving_size: null,
    total_yield: null,
    serving_options: [],
    nutrition: [],
    allergens: [],
    media: [],
    equipment: [],
    references: [],
    variations: [],
    subrecipes: [],
    professional: null,
    extensions: [],
    unknown_sections: [],
    required_sections: [],
    format_minor: 0,
    section_records: {},
    ...defined(input),
    servings: normalizeDecimal(
      input.servings === undefined ? "1" : input.servings,
    ),
  };
}
export function createIngredient(
  input: Pick<Ingredient, "name" | "quantity" | "unit"> & Partial<Ingredient>,
): Ingredient {
  return {
    id: input.id ?? newId(),
    notes: "",
    group: "",
    optional: false,
    substitutions: [],
    recipe_id: null,
    density_g_per_ml: null,
    ...defined(input),
    quantity: normalizeDecimal(input.quantity),
  };
}
export function createStep(
  input: Pick<Step, "description"> & Partial<Step>,
): Step {
  return {
    id: input.id ?? newId(),
    ingredient_ids: [],
    duration_seconds: null,
    temperature: null,
    equipment_ids: [],
    notes: "",
    image_ids: [],
    ...defined(input),
  };
}
export function emptyRecordState(): RecordState {
  return { unknown_fields: [], field_flags: {} };
}
