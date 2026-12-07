'use client';

import { useActionState, useState } from 'react';
import {
  createProductAction,
  setAxesAction,
  setPublicationAction,
  updateProductAction,
  type CatalogFormState,
} from '@/modules/catalog/actions';
import type {
  AttributeDefinition,
  Product,
  SelectOption,
  VariantAxis,
} from '@/db/schema';
import type { AttributeInputDef } from '@/modules/catalog/validation';
import { flattenCategories } from '@/modules/categories/tree';

function Errors({ errors }: { errors?: string[] }) {
  if (!errors?.length) return null;
  return (
    <p className="text-sm text-red-600" role="alert">
      {errors[0]}
    </p>
  );
}

export type DefWithOptions = AttributeDefinition & { options: SelectOption[] };

/** One input bound to an attribute definition, named attr_<id>. */
export function AttributeValueField({
  def,
  value,
}: {
  def: AttributeInputDef;
  value: unknown;
}) {
  const name = `attr_${def.id}`;
  const id = `attr-input-${def.id}`;

  let control: React.ReactNode;

  switch (def.dataType) {
    case 'text':
      control = (
        <textarea
          id={id}
          name={name}
          rows={2}
          defaultValue={typeof value === 'string' ? value : ''}
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
      );
      break;

    case 'number': {
      const unit = (def as { unit?: string | null }).unit;
      control = (
        <div className="flex items-center gap-2">
          <input
            id={id}
            name={name}
            type="number"
            step="any"
            defaultValue={typeof value === 'number' ? String(value) : ''}
            className="rounded-md border border-gray-300 px-3 py-2 text-sm"
          />
          {unit ? (
            <span className="text-sm text-gray-500">{unit}</span>
          ) : null}
        </div>
      );
      break;
    }

    case 'boolean':
      control = (
        <span className="flex items-center gap-2">
          <input type="hidden" name={name} value="false" />
          <input
            id={id}
            name={name}
            type="checkbox"
            value="true"
            defaultChecked={value === true}
            className="rounded"
          />
          <span className="text-sm text-gray-600">Yes</span>
        </span>
      );
      break;

    case 'select':
      control = (
        <select
          id={id}
          name={name}
          defaultValue={typeof value === 'string' ? value : ''}
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        >
          <option value="">—</option>
          {(def.options ?? []).map((option) => (
            <option key={option.id} value={option.value}>
              {option.label}
              {option.archived ? ' (archived)' : ''}
            </option>
          ))}
        </select>
      );
      break;

    case 'multi_select': {
      const selected = Array.isArray(value) ? (value as string[]) : [];
      control = (
        <div className="flex flex-wrap gap-3">
          {(def.options ?? []).map((option) => (
            <label key={option.id} className="flex items-center gap-1.5 text-sm">
              <input
                type="checkbox"
                name={name}
                value={option.value}
                defaultChecked={selected.includes(option.value)}
                className="rounded"
              />
              {option.label}
            </label>
          ))}
        </div>
      );
      break;
    }

    case 'date':
      control = (
        <input
          id={id}
          name={name}
          type="date"
          defaultValue={typeof value === 'string' ? value : ''}
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
      );
      break;

    default:
      control = null;
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {def.label}
        {def.required ? <span className="text-red-500"> *</span> : null}
        {def.archived ? (
          <span className="ml-2 text-xs text-amber-600">(archived)</span>
        ) : null}
      </label>
      {control}
    </div>
  );
}

export function CreateProductForm({
  types,
  categories,
}: {
  types: { id: string; name: string }[];
  categories: { id: string; name: string; parentId: string | null }[];
}) {
  const [state, action, pending] = useActionState<CatalogFormState, FormData>(
    createProductAction,
    null,
  );
  const flat = flattenCategories(
    categories as Parameters<typeof flattenCategories>[0],
  );

  return (
    <form action={action} className="flex w-full max-w-lg flex-col gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor="product-type" className="text-sm font-medium">
          Product type
        </label>
        <select
          id="product-type"
          name="productTypeId"
          required
          defaultValue={types[0]?.id}
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        >
          {types.map((type) => (
            <option key={type.id} value={type.id}>
              {type.name}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="product-category" className="text-sm font-medium">
          Category <span className="text-gray-400">(optional)</span>
        </label>
        <select
          id="product-category"
          name="categoryId"
          defaultValue=""
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        >
          <option value="">— uncategorized —</option>
          {flat.map(({ category, depth }) => (
            <option key={category.id} value={category.id}>
              {' '.repeat(depth)}
              {category.name}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="product-name" className="text-sm font-medium">
          Name
        </label>
        <input
          id="product-name"
          name="name"
          type="text"
          required
          placeholder="Classic T-Shirt"
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
        <Errors errors={state?.errors?.name} />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="product-slug" className="text-sm font-medium">
          Slug
        </label>
        <input
          id="product-slug"
          name="slug"
          type="text"
          required
          pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
          placeholder="classic-t-shirt"
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
        <Errors errors={state?.errors?.slug} />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="product-description" className="text-sm font-medium">
          Description <span className="text-gray-400">(optional)</span>
        </label>
        <textarea
          id="product-description"
          name="description"
          rows={3}
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
      </div>

      {state?.message && <p className="text-sm text-red-600">{state.message}</p>}

      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
      >
        {pending ? 'Creating…' : 'Create product as draft'}
      </button>
    </form>
  );
}

export function ProductEditorForm({
  product,
  defs,
  categories,
}: {
  product: Product;
  defs: DefWithOptions[];
  categories: { id: string; name: string; parentId: string | null }[];
}) {
  const [state, action, pending] = useActionState<CatalogFormState, FormData>(
    updateProductAction,
    null,
  );

  const activeDefs = defs.filter((def) => !def.archived);
  const archivedDefs = defs.filter((def) => def.archived);
  const flat = flattenCategories(
    categories as Parameters<typeof flattenCategories>[0],
  );

  return (
    <form
      action={action}
      key={product.updatedAt.toISOString()}
      className="flex w-full max-w-2xl flex-col gap-4"
    >
      <input type="hidden" name="productId" value={product.id} />

      <div className="flex flex-col gap-1">
        <label htmlFor="edit-name" className="text-sm font-medium">
          Name
        </label>
        <input
          id="edit-name"
          name="name"
          type="text"
          required
          defaultValue={product.name}
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
        <Errors errors={state?.errors?.name} />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="edit-slug" className="text-sm font-medium">
          Slug
        </label>
        <input
          id="edit-slug"
          name="slug"
          type="text"
          required
          defaultValue={product.slug}
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
        <Errors errors={state?.errors?.slug} />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="edit-description" className="text-sm font-medium">
          Description
        </label>
        <textarea
          id="edit-description"
          name="description"
          rows={3}
          defaultValue={product.description ?? ''}
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="edit-category" className="text-sm font-medium">
          Category
        </label>
        <select
          id="edit-category"
          name="categoryId"
          defaultValue={product.categoryId ?? ''}
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        >
          <option value="">— uncategorized —</option>
          {flat.map(({ category, depth }) => (
            <option key={category.id} value={category.id}>
              {' '.repeat(depth)}
              {category.name}
            </option>
          ))}
        </select>
      </div>

      <fieldset className="flex flex-col gap-4 border-t border-gray-200 pt-4">
        <legend className="text-sm font-medium text-gray-700">
          Custom attributes
        </legend>
        {activeDefs.length === 0 && (
          <p className="text-sm text-gray-500">
            This product type has no attributes yet.
          </p>
        )}
        {activeDefs.map((def) => (
          <AttributeValueField
            key={def.id}
            def={def}
            value={product.values[def.id]}
          />
        ))}
        {archivedDefs.map((def) => (
          <AttributeValueField
            key={def.id}
            def={def}
            value={product.values[def.id]}
          />
        ))}
      </fieldset>

      {state?.message && <p className="text-sm text-red-600">{state.message}</p>}

      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
      >
        {pending ? 'Saving…' : 'Save product'}
      </button>
    </form>
  );
}

export function PublicationButtons({
  productId,
  state,
  incomplete,
}: {
  productId: string;
  state: string;
  incomplete: boolean;
}) {
  const [formState, action, pending] = useActionState<
    CatalogFormState,
    FormData
  >(setPublicationAction, null);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {state !== 'published' && (
          <form action={action}>
            <input type="hidden" name="productId" value={productId} />
            <input type="hidden" name="state" value="published" />
            <button
              type="submit"
              disabled={pending}
              className="rounded-md bg-green-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-green-500 disabled:opacity-50"
            >
              Publish
            </button>
          </form>
        )}
        {state === 'published' && (
          <form action={action}>
            <input type="hidden" name="productId" value={productId} />
            <input type="hidden" name="state" value="draft" />
            <button
              type="submit"
              disabled={pending}
              className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
            >
              Unpublish
            </button>
          </form>
        )}
        {state !== 'archived' && (
          <form action={action}>
            <input type="hidden" name="productId" value={productId} />
            <input type="hidden" name="state" value="archived" />
            <button
              type="submit"
              disabled={pending}
              className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
            >
              Archive
            </button>
          </form>
        )}
      </div>
      {incomplete && (
        <p className="text-xs text-amber-700">
          Missing required attributes — publish will be rejected until they are
          filled (existing published products stay live).
        </p>
      )}
      {formState?.message && (
        <p className="text-sm text-red-600" role="alert">
          {formState.message}
        </p>
      )}
      {Object.entries(formState?.errors ?? {}).map(([field, messages]) => (
        <p key={field} className="text-sm text-red-600" role="alert">
          {messages[0]}
        </p>
      ))}
    </div>
  );
}

type AxisDraft = { name: string; values: string };

export function AxesEditor({
  productId,
  axes,
}: {
  productId: string;
  axes: VariantAxis[];
}) {
  const [state, action, pending] = useActionState<CatalogFormState, FormData>(
    setAxesAction,
    null,
  );
  const [drafts, setDrafts] = useState<AxisDraft[]>(
    axes.length > 0
      ? axes.map((axis) => ({ name: axis.name, values: axis.values.join(', ') }))
      : [{ name: '', values: '' }],
  );

  const update = (index: number, patch: Partial<AxisDraft>) => {
    setDrafts((current) =>
      current.map((axis, i) => (i === index ? { ...axis, ...patch } : axis)),
    );
  };

  const parsed = drafts
    .map((draft) => ({
      name: draft.name.trim(),
      values: draft.values
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean),
    }))
    .filter((axis) => axis.name && axis.values.length > 0);

  const total = parsed.reduce((product, axis) => product * axis.values.length, 1);
  const wouldGenerate = parsed.length === 0 ? 1 : total;

  return (
    <form action={action} className="flex w-full max-w-2xl flex-col gap-3">
      <input type="hidden" name="productId" value={productId} />
      <input
        type="hidden"
        name="axesJson"
        value={JSON.stringify(parsed)}
      />

      {drafts.map((draft, index) => (
        <div key={index} className="flex items-end gap-2">
          <div className="flex flex-col gap-1">
            <label className="text-xs text-gray-500">Axis name</label>
            <input
              type="text"
              value={draft.name}
              onChange={(event) => update(index, { name: event.target.value })}
              placeholder="Size"
              className="w-36 rounded-md border border-gray-300 px-3 py-1.5 text-sm"
            />
          </div>
          <div className="flex flex-1 flex-col gap-1">
            <label className="text-xs text-gray-500">
              Values <span className="text-gray-400">(comma separated)</span>
            </label>
            <input
              type="text"
              value={draft.values}
              onChange={(event) => update(index, { values: event.target.value })}
              placeholder="S, M, L"
              className="rounded-md border border-gray-300 px-3 py-1.5 text-sm"
            />
          </div>
          <button
            type="button"
            onClick={() =>
              setDrafts((current) => current.filter((_, i) => i !== index))
            }
            className="rounded-md border border-gray-300 px-2 py-1.5 text-sm text-red-600 hover:bg-red-50"
          >
            Remove
          </button>
        </div>
      ))}

      <button
        type="button"
        onClick={() =>
          setDrafts((current) => [...current, { name: '', values: '' }])
        }
        className="self-start rounded-md border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-50"
      >
        Add axis
      </button>

      <p className="text-xs text-gray-500">
        Combines to {wouldGenerate} variant{wouldGenerate === 1 ? '' : 's'} (cap
        200). Existing variants keep their SKU and price; stale combinations are
        disabled, never deleted.
      </p>

      {state?.message && (
        <p className="text-sm text-red-600" role="alert">
          {state.message}
        </p>
      )}
      {state?.success && (
        <p className="text-sm text-green-600" role="status">
          Axes saved and variants regenerated.
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
      >
        {pending ? 'Regenerating…' : 'Save axes & generate variants'}
      </button>
    </form>
  );
}
