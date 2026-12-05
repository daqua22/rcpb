// Copyright 2026 Daniil Kozar. SPDX-License-Identifier: Apache-2.0
import { CompatibilityError, LimitError, requireValid } from "./errors.js";
import { resolveLimits, type Limits } from "./limits.js";
import type {
  Measurement,
  Preserved,
  Recipe,
  RecordState,
  Substitution,
} from "./model.js";
import { asUint64, decimalParts, fullMatch, rational } from "./numbers.js";
import {
  getSchema,
  listSchema,
  REQUIRED,
  SECTIONS,
  type DataRecord,
  type Schema,
} from "./schema.js";
import { encodeText, nonWhitespace } from "./text.js";
import { convertRational, dimension } from "./units.js";
export function identifier(value: unknown): asserts value is string {
  requireValid(
    typeof value === "string" &&
      fullMatch(/[A-Za-z0-9][A-Za-z0-9._:-]{0,127}/, value),
    "Invalid identifier",
  );
}
export function fourCC(value: unknown): asserts value is string {
  requireValid(
    typeof value === "string" && fullMatch(/[A-Z0-9]{4}/, value),
    "Invalid FourCC",
  );
}
export function requiredText(value: string): void {
  requireValid(
    nonWhitespace(value),
    "Required text must contain a non-whitespace character",
  );
}
export function validateRecordState(
  state: RecordState | undefined,
  schema: Schema,
  limits: Limits,
): void {
  if (state === undefined) return;
  requireValid(
    state !== null &&
      typeof state === "object" &&
      Array.isArray(state.unknown_fields) &&
      state.field_flags !== null &&
      typeof state.field_flags === "object",
    "Invalid preserved record state",
  );
  if (state.unknown_fields.length > limits.maxFields)
    throw new LimitError("Preserved field count exceeded");
  const known = new Set(schema.fields.map((f) => f.id)),
    seen = new Set<number>();
  for (const field of state.unknown_fields) {
    requireValid(
      Number.isInteger(field.id) &&
        field.id > 0 &&
        field.id <= 65535 &&
        !known.has(field.id) &&
        !seen.has(field.id),
      "Duplicate or colliding preserved field ID",
    );
    seen.add(field.id);
    requireValid(
      Number.isInteger(field.kind) &&
        field.kind >= 0 &&
        field.kind <= 255 &&
        (field.flags === 0 || field.flags === 1),
      "Invalid preserved field header",
    );
    if (field.flags & 1)
      throw new CompatibilityError("Unknown required field cannot be written");
    requireValid(
      field.payload instanceof Uint8Array,
      "Preserved field payload must be bytes",
    );
    if (field.payload.length > limits.maxSectionBytes)
      throw new LimitError("Preserved field exceeds section limit");
  }
  for (const [id, flags] of Object.entries(state.field_flags))
    requireValid(
      known.has(Number(id)) &&
        String(Number(id)) === id &&
        (flags === 0 || flags === 1),
      "Invalid preserved known-field flags",
    );
}
export function validateShape(
  value: unknown,
  schema: Schema,
  limits: Limits,
  depth = 0,
): void {
  if (depth > limits.maxRecordDepth)
    throw new LimitError("Record nesting depth exceeded");
  requireValid(
    value !== null && typeof value === "object" && !Array.isArray(value),
    "Expected typed record",
  );
  const record = value as DataRecord;
  validateRecordState((value as Preserved).wire, schema, limits);
  const defaults = schema.defaults();
  for (const field of schema.fields) {
    const v = record[field.name];
    if (v === undefined || v === null) {
      requireValid(
        v === null && !field.required && defaults[field.name] === null,
        `Missing or invalid model field ${field.name}`,
      );
      continue;
    }
    if (field.kind === 1) encodeText(v, limits.maxTextBytes);
    else if (field.kind === 2) asUint64(v, field.name);
    else if (field.kind === 3) {
      requireValid(
        typeof v === "string",
        "Exact decimal fields require strings",
      );
      decimalParts(v);
    } else if (field.kind === 4)
      requireValid(typeof v === "boolean", "Boolean fields require booleans");
    else if (field.kind === 8) {
      requireValid(v instanceof Uint8Array, "Byte fields require Uint8Array");
      if (v.length > limits.maxSectionBytes)
        throw new LimitError("Byte field limit exceeded");
    } else if (field.kind === 5)
      validateShape(v, getSchema(field.child!), limits, depth + 1);
    else if (field.kind === 6 || field.kind === 7) {
      requireValid(Array.isArray(v), "List fields require arrays");
      if (v.length > limits.maxItems)
        throw new LimitError("List item count exceeded");
      for (const item of v)
        if (field.kind === 6) encodeText(item, limits.maxTextBytes);
        else validateShape(item, getSchema(field.child!), limits, depth + 1);
    }
  }
}
function date(value: string | null): void {
  if (value === null) return;
  requireValid(
    fullMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z/, value),
    "Date must be UTC YYYY-MM-DDTHH:MM:SSZ",
  );
  const y = Number(value.slice(0, 4)),
    m = Number(value.slice(5, 7)),
    d = Number(value.slice(8, 10));
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0),
    days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  requireValid(
    y >= 1 &&
      m >= 1 &&
      m <= 12 &&
      d >= 1 &&
      d <= (days[m - 1] ?? 0) &&
      Number(value.slice(11, 13)) < 24 &&
      Number(value.slice(14, 16)) < 60 &&
      Number(value.slice(17, 19)) < 60,
    "Invalid Gregorian calendar date",
  );
}
function unique(items: Array<{ id: string }>): Set<string> {
  const ids = new Set<string>();
  for (const item of items) {
    identifier(item.id);
    requireValid(!ids.has(item.id), "Duplicate ID");
    ids.add(item.id);
  }
  return ids;
}
function measurement(value: Measurement | null, temperature = false): void {
  if (value === null) return;
  const dim = dimension(value.unit);
  if (temperature) {
    requireValid(
      dim === "temperature",
      "Step temperature requires temperature units",
    );
    convertRational(rational(value.quantity), value.unit, "K");
  } else
    requireValid(
      dim !== "temperature" && rational(value.quantity).n > 0n,
      "Measurement must be positive and non-temperature",
    );
}
function substitution(value: Substitution): void {
  requiredText(value.name);
  measurement(value.amount);
  if (value.recipe_id !== null) identifier(value.recipe_id);
}
export function referenceIds(recipe: Recipe): string[] {
  return [
    ...recipe.ingredients.flatMap((i) => [
      i.recipe_id,
      ...i.substitutions.map((s) => s.recipe_id),
    ]),
    ...recipe.variations.flatMap((v) =>
      v.changes.map((c) => c.substitution.recipe_id),
    ),
    ...recipe.references.map((r) => r.recipe_id),
  ].filter((id): id is string => id !== null);
}
export function recipeIndex(
  recipe: Recipe,
  limits: Limits,
): Map<string, Recipe> {
  const index = new Map<string, Recipe>(),
    objects = new Set<Recipe>(),
    stack: Array<[Recipe, number]> = [[recipe, 0]];
  while (stack.length) {
    const [current, depth] = stack.pop()!;
    requireValid(
      current !== null && typeof current === "object",
      "Expected Recipe",
    );
    if (depth > limits.maxEmbedDepth)
      throw new LimitError("Embedded recipe depth exceeded");
    if (index.size >= limits.maxRecipes)
      throw new LimitError("Recipe count exceeded");
    identifier(current.id);
    requireValid(
      !index.has(current.id) && !objects.has(current),
      "Duplicate recipe ID or cyclic embedding",
    );
    index.set(current.id, current);
    objects.add(current);
    requireValid(
      Array.isArray(current.subrecipes),
      "Subrecipes must be an array",
    );
    if (current.subrecipes.length > limits.maxItems)
      throw new LimitError("Subrecipe count exceeded");
    for (const child of current.subrecipes) stack.push([child, depth + 1]);
  }
  return index;
}
export function unresolvedReferences(
  recipe: Recipe,
  overrides: Partial<Limits> = {},
): string[] {
  const index = recipeIndex(recipe, resolveLimits(overrides));
  return [
    ...new Set(
      [...index.values()].flatMap(referenceIds).filter((id) => !index.has(id)),
    ),
  ].sort();
}
function validateGraph(index: Map<string, Recipe>, limits: Limits): void {
  const edges = new Map(
    [...index].map(([id, r]) => [
      id,
      [...new Set(referenceIds(r))].filter((key) => index.has(key)),
    ]),
  );
  const active = new Set<string>(),
    heights = new Map<string, number>();
  for (const start of index.keys()) {
    const stack: Array<[string, boolean]> = [[start, false]];
    while (stack.length) {
      const [node, exit] = stack.pop()!;
      if (exit) {
        active.delete(node);
        let height = 0;
        for (const child of edges.get(node)!)
          height = Math.max(height, 1 + heights.get(child)!);
        if (height > limits.maxReferenceDepth)
          throw new LimitError("Recipe reference depth exceeded");
        heights.set(node, height);
      } else if (!heights.has(node)) {
        requireValid(!active.has(node), "Cyclic recipe reference");
        active.add(node);
        stack.push([node, true]);
        for (const child of edges.get(node)!) stack.push([child, false]);
      }
    }
  }
}
export function validateRecipe(
  recipe: Recipe,
  overrides: Partial<Limits> = {},
): void {
  const limits = resolveLimits(overrides),
    index = recipeIndex(recipe, limits);
  let imagesTotal = 0;
  for (const current of index.values()) {
    requireValid(
      Array.isArray(current.required_sections) &&
        new Set(current.required_sections).size ===
          current.required_sections.length,
      "Invalid or duplicate required_sections",
    );
    requireValid(
      current.required_sections.every(
        (code) => SECTIONS.some((s) => s.code === code) && !REQUIRED.has(code),
      ),
      "Required section must be a supported optional section",
    );
    requireValid(
      !current.required_sections.includes("PROF") ||
        current.professional !== null,
      "Required PROF needs professional data",
    );
    requireValid(
      current.section_records !== null &&
        typeof current.section_records === "object",
      "Missing section preservation state",
    );
    for (const section of SECTIONS) {
      const state = current.section_records[section.code];
      const base = section.direct
        ? getSchema(section.child)
        : listSchema(section.child);
      validateRecordState(state, base, limits);
      if (section.code === "PROF") {
        if (current.professional === null && state?.unknown_fields.length)
          throw new CompatibilityError(
            "Removing professional data would discard unrecognized section fields; retain or explicitly remove that preservation state",
          );
        if (
          current.professional?.wire !== undefined &&
          state !== undefined &&
          current.professional.wire !== state
        )
          throw new CompatibilityError(
            "Ambiguous PROF preservation metadata; use section_records.PROF for an imported section",
          );
      }
      if (section.code === "SUBR") continue;
      const obj =
        section.code === "META" || section.code === "YILD"
          ? { ...current, wire: state }
          : section.code === "PROF"
            ? current.professional
            : {
                items: (current as unknown as DataRecord)[section.attribute],
                wire: state,
              };
      if (obj !== null) validateShape(obj, base, limits);
    }
    requiredText(current.name);
    requireValid(
      Number.isInteger(current.format_minor) &&
        current.format_minor >= 0 &&
        current.format_minor <= 255,
      "Invalid minor version",
    );
    requireValid(current.revision >= 1n, "Revision must be >=1");
    date(current.created_at);
    date(current.modified_at);
    if (current.created_at !== null && current.modified_at !== null)
      requireValid(
        current.modified_at >= current.created_at,
        "Modification predates creation",
      );
    requireValid(
      ["", "easy", "medium", "hard"].includes(current.difficulty),
      "Invalid difficulty",
    );
    requireValid(
      rational(current.servings).n > 0n,
      "Servings must be positive",
    );
    measurement(current.serving_size);
    measurement(current.total_yield);
    for (const option of current.serving_options) {
      requiredText(option.name);
      requireValid(
        rational(option.servings).n > 0n,
        "Serving option must be positive",
      );
      measurement(option.amount);
    }
    const ingredients = unique(current.ingredients),
      equipment = unique(current.equipment),
      mediaIds = unique(current.media);
    unique(current.steps);
    unique(current.references);
    unique(current.variations);
    const refs = (ids: string[], known: Set<string>, label: string) =>
      requireValid(
        ids.every((id) => known.has(id)),
        `Dangling ${label} reference`,
      );
    for (const item of current.ingredients) {
      requiredText(item.name);
      measurement({ quantity: item.quantity, unit: item.unit });
      if (item.density_g_per_ml !== null)
        requireValid(
          rational(item.density_g_per_ml).n > 0n,
          "Density must be positive",
        );
      if (item.recipe_id !== null) identifier(item.recipe_id);
      item.substitutions.forEach(substitution);
    }
    for (const step of current.steps) {
      requiredText(step.description);
      refs(step.ingredient_ids, ingredients, "step ingredient");
      refs(step.equipment_ids, equipment, "step equipment");
      refs(step.image_ids, mediaIds, "step image");
      measurement(step.temperature, true);
    }
    for (const eq of current.equipment) {
      requiredText(eq.name);
      for (const setting of eq.settings) {
        requiredText(setting.key);
        requiredText(setting.value);
      }
    }
    const panels = new Set<string>();
    for (const panel of current.nutrition) {
      const key = `${panel.scope}:${panel.target_id}`;
      requireValid(!panels.has(key), "Duplicate nutrition panel");
      panels.add(key);
      requireValid(
        ["ingredient", "recipe", "serving"].includes(panel.scope),
        "Invalid nutrition scope",
      );
      requireValid(
        rational(panel.basis_quantity).n > 0n,
        "Nutrition basis must be positive",
      );
      if (panel.scope === "ingredient")
        requireValid(
          ingredients.has(panel.target_id) &&
            dimension(panel.basis_unit) !== "temperature",
          "Invalid ingredient nutrition basis",
        );
      else
        requireValid(
          panel.target_id === "" &&
            rational(panel.basis_quantity).compare(rational("1")) === 0 &&
            panel.basis_unit === panel.scope,
          "Invalid declared nutrition basis",
        );
      const nutrients = new Set<string>();
      for (const n of panel.nutrients) {
        requireValid(
          fullMatch(/[a-z][a-z0-9_.-]{0,63}/, n.id) && !nutrients.has(n.id),
          "Invalid or duplicate nutrient ID",
        );
        nutrients.add(n.id);
        requireValid(rational(n.value).n >= 0n, "Nutrient must be nonnegative");
        requireValid(
          n.id === "energy"
            ? n.unit === "kcal"
            : ["g", "mg", "ug"].includes(n.unit),
          "Invalid nutrient unit",
        );
        requiredText(n.source);
        requireValid(
          ["measured", "manufacturer", "estimated"].includes(n.method),
          "Invalid nutrient method",
        );
        requireValid(
          n.significant_digits >= 1n && n.significant_digits <= 9n,
          "Invalid nutrient precision",
        );
      }
    }
    for (const a of current.allergens) {
      requiredText(a.name);
      requireValid(
        ["contains", "may_contain", "free_from"].includes(a.status) &&
          ["declared", "verified"].includes(a.verification),
        "Invalid allergen declaration",
      );
      if (a.verification === "verified") requiredText(a.source);
      refs(a.ingredient_ids, ingredients, "allergen ingredient");
    }
    for (const media of current.media) {
      if (media.data.length > limits.maxImageBytes)
        throw new LimitError("Embedded image limit exceeded");
      imagesTotal += media.data.length;
      if (imagesTotal > limits.maxTotalImageBytes)
        throw new LimitError("Aggregate image limit exceeded");
      const d = media.data;
      const match = (at: number, bytes: number[]) =>
        bytes.every((v, i) => d[at + i] === v);
      requireValid(
        (media.mime_type === "image/png" &&
          match(0, [137, 80, 78, 71, 13, 10, 26, 10])) ||
          (media.mime_type === "image/jpeg" && match(0, [255, 216, 255])) ||
          (media.mime_type === "image/webp" &&
            match(0, [82, 73, 70, 70]) &&
            match(8, [87, 69, 66, 80])),
        "Unsupported image type or signature",
      );
    }
    for (const ref of current.references) {
      requireValid(
        ref.kind === "recipe" || ref.kind === "source",
        "Invalid reference kind",
      );
      requireValid(
        ref.kind !== "recipe" || ref.recipe_id !== null,
        "Recipe reference needs recipe_id",
      );
      if (ref.recipe_id !== null) identifier(ref.recipe_id);
    }
    for (const variation of current.variations) {
      requiredText(variation.name);
      const targets = new Set<string>();
      for (const change of variation.changes) {
        requireValid(
          ingredients.has(change.ingredient_id) &&
            !targets.has(change.ingredient_id),
          "Invalid or duplicate variation target",
        );
        targets.add(change.ingredient_id);
        substitution(change.substitution);
      }
    }
    const pro = current.professional;
    if (pro !== null) {
      measurement(pro.batch_size);
      for (const p of [pro.waste_percent, pro.yield_percent])
        if (p !== null)
          requireValid(
            rational(p).n >= 0n && rational(p).compare(rational("100")) <= 0,
            "Percentage must be 0..100",
          );
      for (const c of pro.safety) {
        requiredText(c.name);
        requiredText(c.instruction);
        requireValid(
          ["declared", "verified"].includes(c.verification),
          "Invalid checkpoint verification",
        );
        if (c.verification === "verified") requiredText(c.source);
      }
      for (const c of pro.ingredient_costs) {
        requireValid(
          ingredients.has(c.ingredient_id) &&
            rational(c.price).n >= 0n &&
            fullMatch(/[A-Z]{3}/, c.currency),
          "Invalid ingredient cost",
        );
        measurement(c.basis);
        date(c.effective_at);
      }
      for (const c of pro.production_costs) {
        requiredText(c.name);
        requireValid(
          rational(c.amount).n >= 0n && fullMatch(/[A-Z]{3}/, c.currency),
          "Invalid production cost",
        );
        date(c.effective_at);
      }
      for (const supplier of pro.suppliers) {
        requireValid(
          ingredients.has(supplier.ingredient_id),
          "Dangling supplier ingredient",
        );
        requiredText(supplier.supplier);
      }
    }
    const namespaces = new Set<string>();
    for (const ext of current.extensions) {
      requireValid(
        fullMatch(/[!-~]+/, ext.namespace) &&
          (ext.namespace.includes(".") || ext.namespace.includes(":")) &&
          !namespaces.has(ext.namespace),
        "Invalid or duplicate extension namespace",
      );
      namespaces.add(ext.namespace);
      requireValid(ext.version >= 1n, "Extension version must be >=1");
      requiredText(ext.media_type);
    }
    requireValid(
      Array.isArray(current.unknown_sections),
      "Unknown sections must be an array",
    );
    if (current.unknown_sections.length > limits.maxSections)
      throw new LimitError("Unknown section count exceeded");
    const opaque = new Set<string>();
    for (const section of current.unknown_sections) {
      fourCC(section.code);
      requireValid(
        !opaque.has(section.code) && !REQUIRED.has(section.code),
        "Duplicate or colliding unknown section",
      );
      opaque.add(section.code);
      requireValid(
        Number.isInteger(section.version) &&
          section.version >= 0 &&
          section.version <= 65535,
        "Invalid section version",
      );
      requireValid(
        typeof section.required === "boolean",
        "Invalid required flag",
      );
      if (section.required)
        throw new CompatibilityError("Unknown required section");
      requireValid(
        !SECTIONS.some((s) => s.code === section.code) || section.version !== 1,
        "Unknown section collides with known schema",
      );
      requireValid(
        section.payload instanceof Uint8Array,
        "Opaque section payload must be bytes",
      );
      if (section.payload.length > limits.maxSectionBytes)
        throw new LimitError("Opaque section limit exceeded");
    }
    validateRecordState(current.embedding_wire, getSchema("Embedded"), limits);
  }
  validateGraph(index, limits);
}
export function hasOpaqueData(value: unknown): boolean {
  if (
    value instanceof Uint8Array ||
    value === null ||
    typeof value !== "object"
  )
    return false;
  if (Array.isArray(value)) return value.some(hasOpaqueData);
  const obj = value as DataRecord;
  if (Array.isArray(obj.unknown_sections) && obj.unknown_sections.length)
    return true;
  if (Array.isArray(obj.unknown_fields) && obj.unknown_fields.length)
    return true;
  return Object.values(obj).some(hasOpaqueData);
}
