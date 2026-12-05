// Copyright 2026 Daniil Kozar. SPDX-License-Identifier: Apache-2.0
import { ValidationError } from "./errors.js";
export interface Limits {
  maxFileBytes: number;
  maxTotalBytes: number;
  maxSectionBytes: number;
  maxSections: number;
  maxTextBytes: number;
  maxFields: number;
  maxItems: number;
  maxRecordDepth: number;
  maxEmbedDepth: number;
  maxReferenceDepth: number;
  maxRecipes: number;
  maxImageBytes: number;
  maxTotalImageBytes: number;
  maxCalculationBits: number;
  maxCalculationOperations: number;
  maxNutritionPaths: number;
}
export const DEFAULT_LIMITS: Readonly<Limits> = Object.freeze({
  maxFileBytes: 64 * 1024 * 1024,
  maxTotalBytes: 128 * 1024 * 1024,
  maxSectionBytes: 32 * 1024 * 1024,
  maxSections: 64,
  maxTextBytes: 1024 * 1024,
  maxFields: 128,
  maxItems: 10_000,
  maxRecordDepth: 16,
  maxEmbedDepth: 8,
  maxReferenceDepth: 32,
  maxRecipes: 256,
  maxImageBytes: 8 * 1024 * 1024,
  maxTotalImageBytes: 32 * 1024 * 1024,
  maxCalculationBits: 4096,
  maxCalculationOperations: 1_000_000,
  maxNutritionPaths: 10_000,
});
export function resolveLimits(overrides: Partial<Limits> = {}): Limits {
  const result = { ...DEFAULT_LIMITS, ...overrides };
  for (const [key, value] of Object.entries(result)) {
    if (!Number.isSafeInteger(value) || value <= 0)
      throw new ValidationError(`${key} must be a positive safe integer`);
  }
  return result;
}
