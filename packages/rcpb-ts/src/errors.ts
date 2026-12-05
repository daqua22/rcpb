// Copyright 2026 Daniil Kozar. SPDX-License-Identifier: Apache-2.0
export class RCPBError extends Error {
  constructor(
    message: string,
    readonly code = "rcpb",
  ) {
    super(message);
    this.name = new.target.name;
  }
}
export class ValidationError extends RCPBError {
  constructor(message: string) {
    super(message, "validation");
  }
}
export class CompatibilityError extends RCPBError {
  constructor(message: string) {
    super(message, "compatibility");
  }
}
export class LimitError extends RCPBError {
  constructor(message: string) {
    super(message, "limit");
  }
}
export class ConversionError extends RCPBError {
  constructor(message: string) {
    super(message, "conversion");
  }
}
export function requireValid(
  condition: unknown,
  message: string,
): asserts condition {
  if (!condition) throw new ValidationError(message);
}
