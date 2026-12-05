// Copyright 2026 Daniil Kozar. SPDX-License-Identifier: Apache-2.0
import {
  readRCPB,
  writeRCPB,
  inspectRCPB,
  calculateNutrition,
  scaleToServings,
  validateRecipe,
  type Recipe,
} from "@rcpb/codec";
import { BROWSER_LIMITS } from "../lib/browser-limits";
function nutrition(recipe: Recipe) {
  try {
    return {
      nutrition: calculateNutrition(recipe, { limits: BROWSER_LIMITS }),
      nutritionError: null,
    };
  } catch (error) {
    return {
      nutrition: null,
      nutritionError:
        error instanceof Error
          ? error.message
          : "Nutrition could not be calculated",
    };
  }
}
self.onmessage = ({ data }) => {
  const { id, operation } = data;
  try {
    let result: unknown;
    if (operation === "read") {
      const bytes = new Uint8Array(data.bytes);
      const recipe = readRCPB(bytes, BROWSER_LIMITS);
      result = {
        recipe,
        info: inspectRCPB(bytes, BROWSER_LIMITS),
        ...nutrition(recipe),
      };
    } else if (operation === "write") {
      const bytes = writeRCPB(data.recipe, BROWSER_LIMITS);
      result = { bytes, info: inspectRCPB(bytes, BROWSER_LIMITS) };
    } else if (operation === "nutrition") {
      validateRecipe(data.recipe, BROWSER_LIMITS);
      result = nutrition(data.recipe);
    } else if (operation === "scale") {
      const recipe = scaleToServings(
        data.recipe,
        data.servings,
        BROWSER_LIMITS,
      );
      result = { recipe, ...nutrition(recipe) };
    } else throw new Error("Unknown worker operation");
    self.postMessage({ id, ok: true, result });
  } catch (error) {
    self.postMessage({
      id,
      ok: false,
      error: error instanceof Error ? error.message : "Invalid recipe",
      code: (error as { code?: string })?.code ?? "INVALID",
    });
  }
};
