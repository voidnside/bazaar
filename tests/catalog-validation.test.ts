import { describe, expect, it } from 'vitest';
import {
  hasMissingRequiredValues,
  mergeWithArchivedValues,
  validateAttributeValue,
  validateProductValues,
  type AttributeInputDef,
} from '@/modules/catalog/validation';
import {
  fromMinorUnits,
  toMinorUnits,
  currencyExponent,
} from '@/modules/catalog/money';

function def(overrides: Partial<AttributeInputDef>): AttributeInputDef {
  return {
    id: 'attr-1',
    key: 'field',
    label: 'Field',
    dataType: 'text',
    required: false,
    archived: false,
    ...overrides,
  };
}

/** Narrow a validation result to its value or throw. */
function ok<T>(result: { ok: true; value: T } | { ok: false; message: string }): T {
  if (!result.ok) throw new Error(result.message);
  return result.value;
}

function opt(value: string) {
  return {
    id: `opt-${value}`,
    attributeId: 'attr-1',
    value,
    label: value,
    archived: false,
    position: 0,
    createdAt: new Date(),
  };
}

describe('validateAttributeValue', () => {
  it('accepts and normalizes valid values per type', () => {
    expect(ok(validateAttributeValue(def({}), 'hello'))).toBe('hello');
    expect(
      ok(validateAttributeValue(def({ dataType: 'number' }), '12.5')),
    ).toBe(12.5);
    expect(
      ok(validateAttributeValue(def({ dataType: 'boolean' }), 'true')),
    ).toBe(true);
    expect(
      ok(validateAttributeValue(def({ dataType: 'date' }), '2026-12-07')),
    ).toBe('2026-12-07');
  });

  it('treats empty input as null', () => {
    expect(ok(validateAttributeValue(def({}), ''))).toBeNull();
    expect(ok(validateAttributeValue(def({}), null))).toBeNull();
    expect(
      ok(validateAttributeValue(def({ dataType: 'multi_select' }), [])),
    ).toBeNull();
  });

  it('rejects values of the wrong shape without coercion', () => {
    expect(validateAttributeValue(def({ dataType: 'number' }), 'abc').ok).toBe(
      false,
    );
    expect(validateAttributeValue(def({ dataType: 'number' }), {}).ok).toBe(
      false,
    );
    expect(validateAttributeValue(def({ dataType: 'date' }), '2026-02-31').ok).toBe(
      false,
    );
    expect(validateAttributeValue(def({ dataType: 'date' }), '07/12/2026').ok).toBe(
      false,
    );
    expect(
      validateAttributeValue(def({ dataType: 'boolean' }), 'yes').ok,
    ).toBe(false);
  });

  it('validates select options including duplicates in multi-select', () => {
    const options = [opt('red'), opt('blue')];
    const selectDef = def({ dataType: 'select', options });
    const multiDef = def({ dataType: 'multi_select', options });

    expect(validateAttributeValue(selectDef, 'red').ok).toBe(true);
    expect(validateAttributeValue(selectDef, 'green').ok).toBe(false);
    expect(validateAttributeValue(multiDef, ['red', 'blue']).ok).toBe(true);
    expect(validateAttributeValue(multiDef, ['red', 'red']).ok).toBe(false);
    expect(validateAttributeValue(multiDef, ['red', 'green']).ok).toBe(false);
    expect(validateAttributeValue(multiDef, 'red').ok).toBe(false);
  });
});

describe('validateProductValues', () => {
  const defs: AttributeInputDef[] = [
    def({ id: 'a1', key: 'title', label: 'Title', required: true }),
    def({ id: 'a2', key: 'weight', label: 'Weight', dataType: 'number' }),
    def({ id: 'a3', key: 'old', label: 'Old field', archived: true }),
  ];

  it('rejects unknown keys', () => {
    const result = validateProductValues(defs, { a1: 'ok', nope: 'x' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.nope).toBeDefined();
  });

  it('enforces required only when requested (publish gate)', () => {
    const draft = validateProductValues(defs, { a2: 3 });
    expect(draft.ok).toBe(true);

    const publish = validateProductValues(defs, { a2: 3 }, { enforceRequired: true });
    expect(publish.ok).toBe(false);
    if (!publish.ok) expect(publish.errors.a1).toBeDefined();
  });

  it('skips archived attributes but preserves their stored values', () => {
    const result = validateProductValues(defs, { a1: 'ok' });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect('a3' in result.values).toBe(false);
      const merged = mergeWithArchivedValues(
        { a3: 'legacy value' },
        result.values,
        defs,
      );
      expect(merged.a3).toBe('legacy value');
      expect(merged.a1).toBe('ok');
    }
  });

  it('reports missing required values for the incomplete badge', () => {
    expect(hasMissingRequiredValues(defs, { a2: 1 })).toBe(true);
    expect(hasMissingRequiredValues(defs, { a1: 'x', a2: 1 })).toBe(false);
    expect(hasMissingRequiredValues(defs, { a1: '', a2: 1 })).toBe(true);
  });
});

describe('money (ADR 0013)', () => {
  it('uses the right exponent per currency', () => {
    expect(currencyExponent('USD')).toBe(2);
    expect(currencyExponent('JPY')).toBe(0);
    expect(currencyExponent('KWD')).toBe(3);
  });

  it('converts decimal input to integer minor units', () => {
    expect(toMinorUnits('19.99', 'USD')).toBe(1999);
    expect(toMinorUnits('19.9', 'USD')).toBe(1990);
    expect(toMinorUnits('100', 'JPY')).toBe(100);
    expect(toMinorUnits('1.5', 'KWD')).toBe(1500);
  });

  it('rejects malformed or over-precise amounts', () => {
    expect(toMinorUnits('abc', 'USD')).toBeNull();
    expect(toMinorUnits('-5', 'USD')).toBeNull();
    expect(toMinorUnits('19.999', 'USD')).toBeNull();
    expect(toMinorUnits('10.5', 'JPY')).toBeNull();
  });

  it('formats minor units back for display', () => {
    expect(fromMinorUnits(1999, 'USD')).toBe('19.99');
    expect(fromMinorUnits(100, 'JPY')).toBe('100');
    expect(fromMinorUnits(1500, 'KWD')).toBe('1.500');
  });
});
