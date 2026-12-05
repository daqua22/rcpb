// Copyright 2026 Daniil Kozar. SPDX-License-Identifier: Apache-2.0
import type { Limits } from "@rcpb/codec";
export const BROWSER_LIMITS: Partial<Limits> = {
  maxFileBytes: 16 * 1024 * 1024,
  maxTotalBytes: 32 * 1024 * 1024,
  maxSectionBytes: 12 * 1024 * 1024,
  maxTextBytes: 256 * 1024,
  maxItems: 1000,
  maxRecipes: 64,
  maxImageBytes: 4 * 1024 * 1024,
  maxTotalImageBytes: 12 * 1024 * 1024,
  maxCalculationOperations: 100_000,
  maxNutritionPaths: 2000,
};
export const WORKER_TIMEOUT_MS = 8000;
export const MAX_IMAGE_PIXELS = 16_000_000;
export const MAX_IMAGE_DIMENSION = 8192;
