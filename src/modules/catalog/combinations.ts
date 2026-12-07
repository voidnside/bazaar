import { VariantCapExceededError } from './errors';

/** Per-product cap on generated variant combinations (ADR 0015). */
export const VARIANT_CAP = 200;

export type AxisInput = { name: string; values: string[] };

export type Combination = Record<string, string>;

/**
 * Cartesian product of the axes, preserving axis and value order.
 * Returns null when the total exceeds the cap (caller raises the error).
 */
export function generateCombinations(
  axes: AxisInput[],
  cap: number = VARIANT_CAP,
): Combination[] | null {
  const cleaned = axes
    .filter((axis) => axis.name.trim() !== '' && axis.values.length > 0)
    .map((axis) => ({
      name: axis.name.trim(),
      values: axis.values.map((value) => value.trim()).filter(Boolean),
    }));

  if (cleaned.length === 0) return [{}];

  let total = 1;
  for (const axis of cleaned) {
    total *= new Set(axis.values).size;
    if (total > cap) return null;
  }

  let combinations: Combination[] = [{}];
  for (const axis of cleaned) {
    const uniqueValues = [...new Set(axis.values)];
    const next: Combination[] = [];
    for (const base of combinations) {
      for (const value of uniqueValues) {
        next.push({ ...base, [axis.name]: value });
      }
    }
    combinations = next;
  }
  return combinations;
}

/** Stable identity string for matching combinations across edits. */
export function combinationKey(combination: Combination): string {
  return Object.keys(combination)
    .sort()
    .map((name) => `${name}=${combination[name]}`)
    .join('|');
}

/** Generate the combinations or throw VariantCapExceededError. */
export function requireCombinations(
  axes: AxisInput[],
  cap: number = VARIANT_CAP,
): Combination[] {
  const combinations = generateCombinations(axes, cap);
  if (combinations === null) throw new VariantCapExceededError(cap);
  return combinations;
}

/** URL-safe slug fragment for auto-generated SKUs. */
export function slugFragment(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
}
