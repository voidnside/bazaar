/** Shared catalog error types. */

// Re-exported so every module raises the same class instance.
export { NotFoundError } from '@/lib/errors';

/** A write was rejected because input values failed validation. */
export class ValidationError extends Error {
  readonly fieldErrors: Record<string, string[]>;

  constructor(fieldErrors: Record<string, string[]>) {
    super('Validation failed');
    this.name = 'ValidationError';
    this.fieldErrors = fieldErrors;
  }
}

/**
 * ADR 0009: an attribute's data type cannot change in place once defined;
 * a type change requires a new field.
 */
export class AttributeTypeChangeError extends Error {
  constructor() {
    super('Attribute data type cannot be changed; create a new field instead');
    this.name = 'AttributeTypeChangeError';
  }
}

/** D-015: generated combinations exceed the per-product cap. */
export class VariantCapExceededError extends Error {
  readonly cap: number;

  constructor(cap: number) {
    super(`This would create more than ${cap} variants`);
    this.name = 'VariantCapExceededError';
    this.cap = cap;
  }
}

/** Unique-constraint violation mapped to a friendly message. */
export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

export function isUniqueViolation(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if ('code' in error && (error as { code?: string }).code === '23505') {
    return true;
  }
  // drizzle-orm wraps driver errors in DrizzleQueryError with `cause`.
  const cause = (error as { cause?: unknown }).cause;
  return (
    cause instanceof Error &&
    'code' in cause &&
    (cause as { code?: string }).code === '23505'
  );
}
