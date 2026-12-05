// Copyright 2026 Daniil Kozar. SPDX-License-Identifier: Apache-2.0
import {
  CompatibilityError,
  ConversionError,
  LimitError,
  requireValid,
} from "./errors.js";
import { resolveLimits, type Limits } from "./limits.js";
import type { Ingredient, Nutrient, NutritionPanel, Recipe } from "./model.js";
import {
  Rational,
  bitLength,
  exactDecimal,
  fullMatch,
  rational,
  roundSignificant,
} from "./numbers.js";
import { convertRational } from "./units.js";
import { hasOpaqueData, recipeIndex, validateRecipe } from "./validation.js";

export function cloneRecipe(recipe: Recipe): Recipe {
  return structuredClone(recipe);
}
function scaled(recipe: Recipe, factor: Rational, limits: Limits): Recipe {
  validateRecipe(recipe, limits);
  requireValid(factor.n > 0n, "Scale factor must be positive");
  if (
    recipe.nutrition.some(
      (panel) => panel.scope !== "ingredient" && hasOpaqueData(panel),
    ) ||
    recipe.professional?.production_costs.some(hasOpaqueData)
  )
    throw new CompatibilityError(
      "Scaling would remove unrecognized fields in declared totals or production costs; retain the original file and edit these records explicitly",
    );
  const out = cloneRecipe(recipe);
  out.servings = exactDecimal(rational(out.servings).mul(factor));
  for (const ingredient of out.ingredients)
    ingredient.quantity = exactDecimal(
      rational(ingredient.quantity).mul(factor),
    );
  if (out.total_yield)
    out.total_yield.quantity = exactDecimal(
      rational(out.total_yield.quantity).mul(factor),
    );
  if (out.professional) {
    if (out.professional.batch_size)
      out.professional.batch_size.quantity = exactDecimal(
        rational(out.professional.batch_size.quantity).mul(factor),
      );
    out.professional.production_costs = [];
  }
  out.nutrition = out.nutrition.filter((panel) => panel.scope === "ingredient");
  out.revision += 1n;
  validateRecipe(out, limits);
  return out;
}
export function scaleRecipe(
  recipe: Recipe,
  factor: string,
  overrides: Partial<Limits> = {},
): Recipe {
  return scaled(recipe, rational(factor), resolveLimits(overrides));
}
export function scaleToServings(
  recipe: Recipe,
  servings: string,
  overrides: Partial<Limits> = {},
): Recipe {
  const limits = resolveLimits(overrides);
  validateRecipe(recipe, limits);
  return scaled(
    recipe,
    rational(servings).div(rational(recipe.servings)),
    limits,
  );
}

export interface NutrientResult {
  value: string | null;
  unit: string;
  status: "complete" | "partial" | "unavailable";
  missing: string[];
  significantDigits: number;
}
export interface NutritionReport {
  total: Record<string, NutrientResult>;
  perServing: Record<string, NutrientResult>;
  portion: Record<string, NutrientResult>;
  portionName: string | null;
}
interface Raw {
  total: Rational;
  known: number;
  missing: string[];
  digits: number;
}
class CalculationBudget {
  operations = 0;
  paths = 0;
  constructor(readonly limits: Limits) {}
  step(): void {
    if (++this.operations > this.limits.maxCalculationOperations)
      throw new LimitError("Nutrition operation budget exceeded");
  }
  missing(count = 1): void {
    this.paths += count;
    if (this.paths > this.limits.maxNutritionPaths)
      throw new LimitError("Nutrition missing-path budget exceeded");
  }
  bound(value: Rational): Rational {
    if (
      Math.max(bitLength(value.n), bitLength(value.d)) >
      this.limits.maxCalculationBits
    )
      throw new LimitError("Nutrition rational bit budget exceeded");
    return value;
  }
}
const defaults = ["energy", "protein", "carbohydrate", "fat"];
const mg = new Set(["sodium", "cholesterol", "caffeine"]);
const ug = new Set([
  "vitamin_a",
  "vitamin_b7",
  "vitamin_b9",
  "vitamin_b12",
  "vitamin_d",
  "vitamin_k",
  "selenium",
  "iodine",
]);
export function nutrientUnit(id: string): string {
  return id === "energy" ? "kcal" : mg.has(id) ? "mg" : ug.has(id) ? "ug" : "g";
}
function childRatio(ingredient: Ingredient, child: Recipe): Rational {
  const amount = rational(ingredient.quantity);
  if (ingredient.unit === "recipe") return amount;
  if (!child.total_yield)
    throw new ConversionError("Embedded recipe has no declared total yield");
  return convertRational(
    amount,
    ingredient.unit,
    child.total_yield.unit,
    ingredient.density_g_per_ml,
  ).div(rational(child.total_yield.quantity));
}
export function calculateNutrition(
  recipe: Recipe,
  options: {
    nutrients?: readonly string[];
    significantDigits?: number;
    portion?: string;
    limits?: Partial<Limits>;
  } = {},
): NutritionReport {
  const limits = resolveLimits(options.limits),
    precision = options.significantDigits ?? 3;
  validateRecipe(recipe, limits);
  requireValid(
    Number.isInteger(precision) && precision >= 1 && precision <= 9,
    "Significant digits must be 1..9",
  );
  const index = recipeIndex(recipe, limits),
    knownIds = new Set<string>();
  for (const r of index.values())
    for (const panel of r.nutrition)
      for (const n of panel.nutrients) knownIds.add(n.id);
  const ids = options.nutrients
    ? [...options.nutrients]
    : [
        ...defaults,
        ...[...knownIds].filter((id) => !defaults.includes(id)).sort(),
      ];
  requireValid(
    new Set(ids).size === ids.length &&
      ids.every(
        (id) =>
          typeof id === "string" && fullMatch(/[a-z][a-z0-9_.-]{0,63}/, id),
      ),
    "Invalid or duplicate requested nutrient",
  );
  if (ids.length > limits.maxItems)
    throw new LimitError("Too many requested nutrients");
  const panels = new Map<string, Map<string, NutritionPanel>>(),
    facts = new Map<NutritionPanel, Map<string, Nutrient>>();
  for (const r of index.values()) {
    const perRecipe = new Map<string, NutritionPanel>();
    for (const panel of r.nutrition)
      if (panel.scope === "ingredient") {
        perRecipe.set(panel.target_id, panel);
        facts.set(panel, new Map(panel.nutrients.map((n) => [n.id, n])));
      }
    panels.set(r.id, perRecipe);
  }
  const cache = new Map<string, Map<string, Raw>>(),
    budget = new CalculationBudget(limits);
  function total(current: Recipe, nutrientId: string): Raw {
    const cached = cache.get(current.id)?.get(nutrientId);
    if (cached) return cached;
    let sum = new Rational(0n),
      known = 0,
      digits = 9;
    const missing: string[] = [];
    for (const ingredient of current.ingredients) {
      budget.step();
      const path = `${current.id}/${ingredient.id}`,
        panel = panels.get(current.id)?.get(ingredient.id),
        nutrient = panel ? facts.get(panel)?.get(nutrientId) : undefined;
      if (panel && nutrient) {
        let contribution: Rational;
        try {
          const amount = convertRational(
            rational(ingredient.quantity),
            ingredient.unit,
            panel.basis_unit,
            ingredient.density_g_per_ml,
          );
          contribution = rational(nutrient.value)
            .mul(amount)
            .div(rational(panel.basis_quantity));
          if (nutrientId !== "energy")
            contribution = convertRational(
              contribution,
              nutrient.unit,
              nutrientUnit(nutrientId),
            );
        } catch (error) {
          if (!(error instanceof ConversionError)) throw error;
          budget.missing();
          missing.push(`${path}: ${error.message}`);
          continue;
        }
        sum = budget.bound(sum.add(budget.bound(contribution)));
        known++;
        digits = Math.min(digits, Number(nutrient.significant_digits));
      } else if (
        ingredient.recipe_id !== null &&
        index.has(ingredient.recipe_id)
      ) {
        const child = index.get(ingredient.recipe_id)!;
        let ratio: Rational;
        try {
          ratio = childRatio(ingredient, child);
        } catch (error) {
          if (!(error instanceof ConversionError)) throw error;
          budget.missing();
          missing.push(`${path}: ${error.message}`);
          continue;
        }
        const raw = total(child, nutrientId);
        sum = budget.bound(sum.add(budget.bound(raw.total.mul(ratio))));
        known += raw.known ? 1 : 0;
        if (raw.known) digits = Math.min(digits, raw.digits);
        budget.missing(raw.missing.length);
        missing.push(...raw.missing.map((item) => `${path}/${item}`));
      } else {
        budget.missing();
        missing.push(`${path}: missing ${nutrientId}`);
      }
    }
    if (!current.ingredients.length) {
      budget.missing();
      missing.push(`${current.id}: no ingredients`);
    }
    const raw = { total: sum, known, missing, digits };
    let perRecipe = cache.get(current.id);
    if (!perRecipe) {
      perRecipe = new Map();
      cache.set(current.id, perRecipe);
    }
    perRecipe.set(nutrientId, raw);
    return raw;
  }
  let portionFactor = new Rational(1n);
  if (options.portion !== undefined) {
    const matches = recipe.serving_options.filter(
      (o) => o.name === options.portion,
    );
    requireValid(
      matches.length === 1,
      "Portion name must match exactly one serving option",
    );
    portionFactor = rational(matches[0]!.servings);
  }
  const report: NutritionReport = {
    total: Object.create(null) as Record<string, NutrientResult>,
    perServing: Object.create(null) as Record<string, NutrientResult>,
    portion: Object.create(null) as Record<string, NutrientResult>,
    portionName: options.portion ?? null,
  };
  function result(
    raw: Raw,
    unit: string,
    multiplier: Rational,
  ): NutrientResult {
    const digits = Math.min(precision, raw.digits);
    return {
      value: raw.known
        ? roundSignificant(budget.bound(raw.total.mul(multiplier)), digits)
        : null,
      unit,
      status: !raw.known
        ? "unavailable"
        : raw.missing.length
          ? "partial"
          : "complete",
      missing: raw.missing,
      significantDigits: digits,
    };
  }
  for (const id of ids) {
    const raw = total(recipe, id),
      unit = nutrientUnit(id);
    report.total[id] = result(raw, unit, new Rational(1n));
    report.perServing[id] = result(
      raw,
      unit,
      new Rational(1n).div(rational(recipe.servings)),
    );
    if (options.portion !== undefined)
      report.portion[id] = result(
        raw,
        unit,
        portionFactor.div(rational(recipe.servings)),
      );
  }
  return report;
}
