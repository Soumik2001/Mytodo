import { BadRequestException } from '@nestjs/common';

// Small request-body checks. Each returns the cleaned value or answers 400.
export function text(value: unknown, field: string, max: number, required = true): string {
  if (typeof value !== 'string') {
    if (!required && value === undefined) return '';
    throw new BadRequestException(`${field} must be text`);
  }
  const clean = value.trim();
  if (required && !clean) throw new BadRequestException(`${field} is required`);
  if (clean.length > max) throw new BadRequestException(`${field} is too long`);
  return clean;
}

export function oneOf<T extends string>(value: unknown, field: string, allowed: readonly T[]): T {
  if (!allowed.includes(value as T)) {
    throw new BadRequestException(`${field} must be one of: ${allowed.join(', ')}`);
  }
  return value as T;
}

export function int(value: unknown, field: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw new BadRequestException(`${field} must be a whole number`);
  return n;
}
