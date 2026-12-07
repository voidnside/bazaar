import type { FilterableDef, SearchParams } from '@/modules/storefront/service';

/**
 * GET-based facet panel. Only filterable, non-archived attributes are
 * rendered — the server-side parseFilters applies the same rule.
 */
export function FilterPanel({
  storeSlug,
  defs,
  params,
}: {
  storeSlug: string;
  defs: FilterableDef[];
  params: SearchParams;
}) {
  if (defs.length === 0) return null;

  const current = (def: FilterableDef): string[] => {
    const raw = params[`f_${def.id}`];
    if (!raw) return [];
    return Array.isArray(raw) ? raw : [raw];
  };

  return (
    <form
      action={`/stores/${storeSlug}`}
      method="get"
      className="flex flex-col gap-4"
    >
      <p className="text-sm font-semibold text-gray-700">Filters</p>

      {defs.map((def) => {
        const selected = current(def);

        if (def.dataType === 'select' || def.dataType === 'multi_select') {
          return (
            <fieldset key={def.id} className="flex flex-col gap-1">
              <legend className="text-sm font-medium text-gray-600">
                {def.label}
              </legend>
              {def.options?.map((option) => (
                <label
                  key={option.value}
                  className="flex items-center gap-2 text-sm"
                >
                  <input
                    type="checkbox"
                    name={`f_${def.id}`}
                    value={option.value}
                    defaultChecked={selected.includes(option.value)}
                    className="rounded"
                  />
                  {option.label}
                </label>
              ))}
            </fieldset>
          );
        }

        if (def.dataType === 'boolean') {
          return (
            <label key={def.id} className="flex flex-col gap-1 text-sm">
              <span className="font-medium text-gray-600">{def.label}</span>
              <select
                name={`f_${def.id}`}
                defaultValue={selected[0] ?? ''}
                className="rounded-md border border-gray-300 px-2 py-1.5 text-sm"
              >
                <option value="">Any</option>
                <option value="true">Yes</option>
                <option value="false">No</option>
              </select>
            </label>
          );
        }

        return (
          <label key={def.id} className="flex flex-col gap-1 text-sm">
            <span className="font-medium text-gray-600">
              {def.label}
              {def.dataType === 'number' ? ' (equals)' : ''}
            </span>
            <input
              type={def.dataType === 'date' ? 'date' : 'text'}
              name={`f_${def.id}`}
              defaultValue={selected[0] ?? ''}
              className="rounded-md border border-gray-300 px-2 py-1.5 text-sm"
            />
          </label>
        );
      })}

      <div className="flex items-center gap-3">
        <button
          type="submit"
          className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-500"
        >
          Apply
        </button>
        <a
          href={`/stores/${storeSlug}`}
          className="text-sm text-blue-600 hover:underline"
        >
          Clear
        </a>
      </div>
    </form>
  );
}
