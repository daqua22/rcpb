// Copyright 2026 Daniil Kozar. SPDX-License-Identifier: Apache-2.0
export { readRCPB, writeRCPB, inspectRCPB, crc32 } from "./codec.js";
export type { FileInfo, SectionInfo } from "./codec.js";
export {
  RCPBError,
  ValidationError,
  CompatibilityError,
  LimitError,
  ConversionError,
} from "./errors.js";
export { DEFAULT_LIMITS, resolveLimits } from "./limits.js";
export type { Limits } from "./limits.js";
export * from "./model.js";
export { normalizeDecimal } from "./numbers.js";
export {
  cloneRecipe,
  scaleRecipe,
  scaleToServings,
  calculateNutrition,
  nutrientUnit,
} from "./calculations.js";
export type { NutrientResult, NutritionReport } from "./calculations.js";
export { UNITS, convertQuantity, dimension } from "./units.js";
export {
  validateRecipe,
  unresolvedReferences,
  hasOpaqueData,
} from "./validation.js";
export const FORMAT_VERSION = Object.freeze([1, 0] as const);
export const VERSION = "1.0.0-rc.1";
