import { fromMinorUnits } from '@/modules/catalog/money';

type OptionLike = { value: string; label: string };

type DefLike = {
  label: string;
  dataType: string;
  unit?: string | null;
  options?: OptionLike[];
};

/** Human-readable rendering of a stored attribute value (Phase 3). */
export function renderAttributeValue(def: DefLike, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';

  switch (def.dataType) {
    case 'boolean':
      return value === true || value === 'true' ? 'Yes' : 'No';
    case 'number': {
      const unit = def.unit ? ` ${def.unit}` : '';
      return `${String(value)}${unit}`;
    }
    case 'select': {
      const option = def.options?.find((entry) => entry.value === value);
      return option?.label ?? String(value);
    }
    case 'multi_select': {
      if (!Array.isArray(value)) return String(value);
      return value
        .map((entry) => def.options?.find((o) => o.value === entry)?.label ?? String(entry))
        .join(', ');
    }
    default:
      return String(value);
  }
}

export function formatPrice(minorAmount: number, currency: string): string {
  const symbolless = fromMinorUnits(minorAmount, currency);
  return `${symbolless} ${currency}`;
}
