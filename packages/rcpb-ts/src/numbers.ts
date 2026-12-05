// Copyright 2026 Daniil Kozar. SPDX-License-Identifier: Apache-2.0
import { ValidationError, requireValid } from "./errors.js";
export const I64_MIN = -(1n << 63n),
  I64_MAX = (1n << 63n) - 1n,
  U64_MAX = (1n << 64n) - 1n;
export function fullMatch(pattern: RegExp, value: string): boolean {
  const match = pattern.exec(value);
  return match !== null && match[0].length === value.length;
}
export function decimalParts(value: string): {
  coefficient: bigint;
  scale: number;
} {
  requireValid(
    typeof value === "string" && value.length <= 256,
    "Decimals require strings of at most 256 characters; Number inputs are forbidden",
  );
  const match = /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:[eE]([+-]?\d+))?/.exec(
    value,
  );
  requireValid(
    match && match[0].length === value.length,
    "Invalid exact decimal",
  );
  const fractional = match[3] ?? match[4] ?? "";
  let digits = ((match[2] ?? "") + fractional).replace(/^0+/, "");
  if (!digits) return { coefficient: 0n, scale: 0 };
  let exponent = Number(match[5] ?? "0") - fractional.length;
  requireValid(
    Number.isSafeInteger(exponent),
    "Decimal exponent is out of range",
  );
  while (exponent < 0 && digits.endsWith("0")) {
    digits = digits.slice(0, -1);
    exponent++;
  }
  requireValid(
    exponent >= -9 && digits.length + Math.max(exponent, 0) <= 19,
    "Decimal exceeds signed-64 coefficient / scale-9 representation",
  );
  let coefficient = BigInt(digits) * (match[1] === "-" ? -1n : 1n);
  if (exponent > 0) coefficient *= 10n ** BigInt(exponent);
  requireValid(
    coefficient >= I64_MIN && coefficient <= I64_MAX,
    "Decimal coefficient overflow",
  );
  return { coefficient, scale: Math.max(0, -exponent) };
}
export function formatAtExponent(
  coefficient: bigint,
  exponent: number,
): string {
  const sign = coefficient < 0n ? "-" : "";
  let digits = (coefficient < 0n ? -coefficient : coefficient).toString();
  if (exponent >= 0) return sign + digits + "0".repeat(exponent);
  const places = -exponent;
  digits = digits.padStart(places + 1, "0");
  return sign + digits.slice(0, -places) + "." + digits.slice(-places);
}
export function normalizeDecimal(value: string): string {
  const d = decimalParts(value);
  return formatAtExponent(d.coefficient, -d.scale);
}
function gcd(a: bigint, b: bigint): bigint {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b) {
    const next = a % b;
    a = b;
    b = next;
  }
  return a;
}
export class Rational {
  readonly n: bigint;
  readonly d: bigint;
  constructor(n: bigint, d = 1n) {
    requireValid(d !== 0n, "Division by zero");
    if (d < 0n) {
      n = -n;
      d = -d;
    }
    const g = gcd(n, d);
    this.n = n / g;
    this.d = d / g;
  }
  add(v: Rational): Rational {
    return new Rational(this.n * v.d + v.n * this.d, this.d * v.d);
  }
  sub(v: Rational): Rational {
    return new Rational(this.n * v.d - v.n * this.d, this.d * v.d);
  }
  mul(v: Rational): Rational {
    return new Rational(this.n * v.n, this.d * v.d);
  }
  div(v: Rational): Rational {
    return new Rational(this.n * v.d, this.d * v.n);
  }
  compare(v: Rational): number {
    const n = this.n * v.d - v.n * this.d;
    return n < 0n ? -1 : n > 0n ? 1 : 0;
  }
}
export function rational(value: string): Rational {
  const d = decimalParts(value);
  return new Rational(d.coefficient, 10n ** BigInt(d.scale));
}
export function exactDecimal(value: Rational): string {
  let d = value.d,
    twos = 0,
    fives = 0;
  while (d % 2n === 0n && twos <= 9) {
    d /= 2n;
    twos++;
  }
  while (d % 5n === 0n && fives <= 9) {
    d /= 5n;
    fives++;
  }
  const scale = Math.max(twos, fives);
  requireValid(
    d === 1n && scale <= 9,
    "Exact result cannot be represented at scale <=9",
  );
  const coefficient =
    value.n * 2n ** BigInt(scale - twos) * 5n ** BigInt(scale - fives);
  return normalizeDecimal(formatAtExponent(coefficient, -scale));
}
function roundedCoefficient(value: Rational, exponent: number): bigint {
  let n = value.n < 0n ? -value.n : value.n,
    d = value.d;
  if (exponent < 0) n *= 10n ** BigInt(-exponent);
  else d *= 10n ** BigInt(exponent);
  let q = n / d;
  const r = n % d;
  if (r * 2n > d || (r * 2n === d && q % 2n !== 0n)) q++;
  return value.n < 0n ? -q : q;
}
export function roundToExponent(value: Rational, exponent: number): string {
  return formatAtExponent(roundedCoefficient(value, exponent), exponent);
}
export function roundSignificant(value: Rational, digits: number): string {
  requireValid(
    Number.isInteger(digits) && digits >= 1 && digits <= 9,
    "Significant digits must be 1..9",
  );
  if (value.n === 0n) return "0";
  const n = value.n < 0n ? -value.n : value.n,
    d = value.d;
  let adjusted = n.toString().length - d.toString().length;
  if (
    adjusted >= 0
      ? n < d * 10n ** BigInt(adjusted)
      : n * 10n ** BigInt(-adjusted) < d
  )
    adjusted--;
  let exponent = adjusted - digits + 1,
    coefficient = roundedCoefficient(value, exponent);
  if (
    (coefficient < 0n ? -coefficient : coefficient).toString().length > digits
  ) {
    coefficient /= 10n;
    exponent++;
  }
  return formatAtExponent(coefficient, exponent);
}
export function bitLength(value: bigint): number {
  return (value < 0n ? -value : value).toString(2).length;
}
export function asUint64(
  value: unknown,
  label: string,
): asserts value is bigint {
  if (typeof value !== "bigint" || value < 0n || value > U64_MAX)
    throw new ValidationError(`${label} must be an unsigned 64-bit BigInt`);
}
