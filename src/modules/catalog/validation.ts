import type { AttributeDefinition, SelectOption } from '@/db/schema';

export const ATTRIBUTE_DATA_TYPES = [
  'text',
  'number',
  'boolean',
  'select',
  'multi_select',
  'date',
] as const;

export type AttributeDataType = (typeof ATTRIBUTE_DATA_TYPES)[number];

export function isAttributeDataType(value: string): value is AttributeDataType {
  return (ATTRIBUTE_DATA_TYPES as readonly string[]).includes(value);
}

const MAX_TEXT_LENGTH = 5000;
const MAX_MULTI_SELECT = 50;

export type AttributeInputDef = Pick<
  AttributeDefinition,
  'id' | 'key' | 'label' | 'dataType' | 'required' | 'archived'
> & { options?: SelectOption[] };

export type ValuesValidation =
  | { ok: true; values: Record<string, unknown> }
  | { ok: false; errors: Record<string, string[]> };

export type ValidateOptions = {
  /**
   * When true, missing required values are rejected. Used for product
   * creation as published and publish transitions only — edits and drafts
   * are never blocked by a missing required value (ADR 0017).
   */
  enforceRequired?: boolean;
};

function isEmpty(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string' && value.trim() === '') return true;
  if (Array.isArray(value) && value.length === 0) return true;
  return false;
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return false;
  // Rejects 2026-02-31 style rollovers.
  return date.toISOString().slice(0, 10) === value;
}

/**
 * Validate a single value against one attribute definition.
 * Returns the normalized value or an error message. Never silently coerces
 * a value of the wrong shape (ADR 0009).
 */
export function validateAttributeValue(
  def: AttributeInputDef,
  raw: unknown,
): { ok: true; value: unknown } | { ok: false; message: string } {
  if (isEmpty(raw)) {
    return { ok: true, value: null };
  }

  switch (def.dataType as AttributeDataType) {
    case 'text': {
      if (typeof raw !== 'string') {
        return { ok: false, message: `${def.label} must be text` };
      }
      if (raw.length > MAX_TEXT_LENGTH) {
        return {
          ok: false,
          message: `${def.label} must be at most ${MAX_TEXT_LENGTH} characters`,
        };
      }
      return { ok: true, value: raw };
    }

    case 'number': {
      let numeric: number;
      if (typeof raw === 'number') {
        numeric = raw;
      } else if (typeof raw === 'string' && /^-?\d+(\.\d+)?$/.test(raw.trim())) {
        numeric = Number(raw.trim());
      } else {
        return { ok: false, message: `${def.label} must be a number` };
      }
      if (!Number.isFinite(numeric)) {
        return { ok: false, message: `${def.label} must be a number` };
      }
      return { ok: true, value: numeric };
    }

    case 'boolean': {
      if (typeof raw === 'boolean') return { ok: true, value: raw };
      // Checkbox forms submit "true"/"false" strings.
      if (raw === 'true') return { ok: true, value: true };
      if (raw === 'false') return { ok: true, value: false };
      return { ok: false, message: `${def.label} must be true or false` };
    }

    case 'select': {
      if (typeof raw !== 'string') {
        return { ok: false, message: `${def.label} must be one of its options` };
      }
      const allowed = new Set((def.options ?? []).map((option) => option.value));
      if (!allowed.has(raw)) {
        return { ok: false, message: `${def.label} must be one of its options` };
      }
      return { ok: true, value: raw };
    }

    case 'multi_select': {
      if (!Array.isArray(raw) || raw.some((entry) => typeof entry !== 'string')) {
        return { ok: false, message: `${def.label} must be a list of options` };
      }
      const values = raw as string[];
      if (values.length > MAX_MULTI_SELECT) {
        return {
          ok: false,
          message: `${def.label} has too many selections`,
        };
      }
      if (new Set(values).size !== values.length) {
        return { ok: false, message: `${def.label} has duplicate selections` };
      }
      const allowed = new Set((def.options ?? []).map((option) => option.value));
      if (values.some((entry) => !allowed.has(entry))) {
        return { ok: false, message: `${def.label} must be one of its options` };
      }
      return { ok: true, value: values };
    }

    case 'date': {
      if (typeof raw !== 'string' || !validDate(raw)) {
        return { ok: false, message: `${def.label} must be a valid date` };
      }
      return { ok: true, value: raw };
    }

    default:
      return { ok: false, message: `${def.label} has an unknown type` };
  }
}

/**
 * Validate a full values object against a product type's attribute
 * definitions. Archived attributes are excluded from validation; their
 * stored values are preserved untouched (ADR 0009: archive, never destroy).
 */
export function validateProductValues(
  defs: AttributeInputDef[],
  incoming: Record<string, unknown>,
  options: ValidateOptions = {},
): ValuesValidation {
  const activeDefs = defs.filter((def) => !def.archived);
  const activeIds = new Set(activeDefs.map((def) => def.id));
  const errors: Record<string, string[]> = {};
  const values: Record<string, unknown> = {};

  // Reject unknown keys outright — values must come from the definition.
  for (const key of Object.keys(incoming)) {
    if (!activeIds.has(key)) {
      errors[key] = ['Unknown attribute'];
    }
  }

  for (const def of activeDefs) {
    const raw = incoming[def.id];
    const result = validateAttributeValue(def, raw);
    if (!result.ok) {
      errors[def.id] = [result.message];
      continue;
    }

    if (options.enforceRequired && def.required && result.value === null) {
      errors[def.id] = [`${def.label} is required`];
      continue;
    }

    values[def.id] = result.value;
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, values };
}

/**
 * Merge freshly validated values with what is stored, keeping entries for
 * archived attributes so archival never destroys data (ADR 0009).
 */
export function mergeWithArchivedValues(
  existing: Record<string, unknown>,
  validated: Record<string, unknown>,
  defs: AttributeInputDef[],
): Record<string, unknown> {
  const archivedIds = new Set(
    defs.filter((def) => def.archived).map((def) => def.id),
  );
  const merged: Record<string, unknown> = { ...validated };
  for (const [key, value] of Object.entries(existing)) {
    if (archivedIds.has(key) && !(key in merged)) {
      merged[key] = value;
    }
  }
  return merged;
}

/** True when the product is missing any required active attribute value. */
export function hasMissingRequiredValues(
  defs: AttributeInputDef[],
  values: Record<string, unknown>,
): boolean {
  return defs
    .filter((def) => !def.archived && def.required)
    .some((def) => isEmpty(values[def.id]));
}
