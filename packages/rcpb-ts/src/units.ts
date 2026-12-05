// Copyright 2026 Daniil Kozar. SPDX-License-Identifier: Apache-2.0
import { ConversionError, requireValid } from "./errors.js";
import type { Unit } from "./model.js";
import { Rational, rational, roundToExponent } from "./numbers.js";
type Dimension =
  "mass" | "volume" | "count" | "serving" | "batch" | "recipe" | "temperature";
const r = (n: bigint, d = 1n) => new Rational(n, d);
const factor = (value: string) => {
  const [a, b = ""] = value.split(".");
  return new Rational(BigInt((a ?? "0") + b), 10n ** BigInt(b.length));
};
export const UNIT_FACTORS: Readonly<
  Record<Unit, readonly [Dimension, Rational]>
> = {
  ug: ["mass", r(1n, 1_000_000n)],
  mg: ["mass", r(1n, 1000n)],
  g: ["mass", r(1n)],
  kg: ["mass", r(1000n)],
  oz: ["mass", factor("28.349523125")],
  lb: ["mass", factor("453.59237")],
  ml: ["volume", r(1n)],
  l: ["volume", r(1000n)],
  tsp_us: ["volume", factor("4.92892159375")],
  tbsp_us: ["volume", factor("14.78676478125")],
  fl_oz_us: ["volume", factor("29.5735295625")],
  cup_us: ["volume", factor("236.5882365")],
  pt_us: ["volume", factor("473.176473")],
  qt_us: ["volume", factor("946.352946")],
  gal_us: ["volume", factor("3785.411784")],
  count: ["count", r(1n)],
  serving: ["serving", r(1n)],
  batch: ["batch", r(1n)],
  recipe: ["recipe", r(1n)],
  degC: ["temperature", r(1n)],
  degF: ["temperature", r(1n)],
  K: ["temperature", r(1n)],
};
export const UNITS = Object.freeze(Object.keys(UNIT_FACTORS) as Unit[]);
export function dimension(unit: string): Dimension {
  if (!Object.hasOwn(UNIT_FACTORS, unit))
    throw new ConversionError(`Unknown unit: ${unit}`);
  return UNIT_FACTORS[unit as Unit][0];
}
export function convertRational(
  amount: Rational,
  source: string,
  target: string,
  density: string | null = null,
): Rational {
  const left = dimension(source),
    right = dimension(target);
  if (left === "temperature" && right === "temperature") {
    let c = amount;
    if (source === "degF") c = amount.sub(r(32n)).mul(r(5n, 9n));
    else if (source === "K") c = amount.sub(rational("273.15"));
    if (c.compare(rational("-273.15")) < 0)
      throw new ConversionError("Temperature is below absolute zero");
    return target === "degF"
      ? c.mul(r(9n, 5n)).add(r(32n))
      : target === "K"
        ? c.add(rational("273.15"))
        : c;
  }
  const from = UNIT_FACTORS[source as Unit][1],
    to = UNIT_FACTORS[target as Unit][1];
  if (left === right) return amount.mul(from).div(to);
  if (
    ((left === "mass" && right === "volume") ||
      (left === "volume" && right === "mass")) &&
    density !== null
  ) {
    const d = rational(density);
    if (d.n <= 0n) throw new ConversionError("Density must be positive");
    const base = amount.mul(from);
    return (left === "mass" ? base.div(d) : base.mul(d)).div(to);
  }
  throw new ConversionError(
    `Cannot convert ${source} to ${target} without an explicit compatible basis`,
  );
}
export function convertQuantity(
  amount: string,
  source: Unit,
  target: Unit,
  options: { decimalPlaces?: number; density_g_per_ml?: string } = {},
): string {
  const places = options.decimalPlaces ?? 9;
  requireValid(
    Number.isInteger(places) && places >= 0 && places <= 9,
    "decimalPlaces must be 0..9",
  );
  return roundToExponent(
    convertRational(
      rational(amount),
      source,
      target,
      options.density_g_per_ml ?? null,
    ),
    -places,
  );
}
