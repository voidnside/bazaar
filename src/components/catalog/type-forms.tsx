'use client';

import { useActionState } from 'react';
import {
  addOptionAction,
  archiveAttributeAction,
  archiveOptionAction,
  createAttributeAction,
  createTypeAction,
  updateAttributeAction,
  type CatalogFormState,
} from '@/modules/catalog/actions';
import type { AttributeDefinition, SelectOption } from '@/db/schema';

function Errors({ errors }: { errors?: string[] }) {
  if (!errors?.length) return null;
  return (
    <p className="text-sm text-red-600" role="alert">
      {errors[0]}
    </p>
  );
}

function Success({ show }: { show?: boolean }) {
  if (!show) return null;
  return (
    <p className="text-sm text-green-600" role="status">
      Saved.
    </p>
  );
}

export function CreateTypeForm() {
  const [state, action, pending] = useActionState<CatalogFormState, FormData>(
    createTypeAction,
    null,
  );

  return (
    <form action={action} className="flex w-full max-w-sm flex-col gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor="type-name" className="text-sm font-medium">
          Product type name
        </label>
        <input
          id="type-name"
          name="name"
          type="text"
          required
          placeholder="T-Shirt"
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
        <Errors errors={state?.errors?.name} />
      </div>
      <Errors errors={state?.errors?.form} />
      {state?.message && <p className="text-sm text-red-600">{state.message}</p>}
      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
      >
        {pending ? 'Creating…' : 'Create product type'}
      </button>
    </form>
  );
}

const DATA_TYPE_LABELS: Record<string, string> = {
  text: 'Text',
  number: 'Number (with optional unit)',
  boolean: 'Yes / no',
  select: 'Single select',
  multi_select: 'Multi select',
  date: 'Date',
};

export function CreateAttributeForm({ typeId }: { typeId: string }) {
  const [state, action, pending] = useActionState<CatalogFormState, FormData>(
    createAttributeAction,
    null,
  );

  return (
    <form action={action} className="flex w-full max-w-lg flex-col gap-3">
      <input type="hidden" name="typeId" value={typeId} />

      <div className="flex gap-3">
        <div className="flex flex-1 flex-col gap-1">
          <label htmlFor="attr-label" className="text-sm font-medium">
            Label
          </label>
          <input
            id="attr-label"
            name="label"
            type="text"
            required
            placeholder="Material"
            className="rounded-md border border-gray-300 px-3 py-2 text-sm"
          />
          <Errors errors={state?.errors?.label} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="attr-type" className="text-sm font-medium">
            Type
          </label>
          <select
            id="attr-type"
            name="dataType"
            className="rounded-md border border-gray-300 px-3 py-2 text-sm"
            defaultValue="text"
          >
            {Object.entries(DATA_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="attr-unit" className="text-sm font-medium">
          Unit <span className="text-gray-500">(numbers only, optional)</span>
        </label>
        <input
          id="attr-unit"
          name="unit"
          type="text"
          placeholder="kg, cm, mm…"
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="attr-options" className="text-sm font-medium">
          Options <span className="text-gray-500">(one per line, selects only)</span>
        </label>
        <textarea
          id="attr-options"
          name="options"
          rows={3}
          placeholder={'Cotton\nPolyester\nWool'}
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
      </div>

      <div className="flex gap-6 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="required" className="rounded" />
          Required
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="visible" defaultChecked className="rounded" />
          Visible
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="filterable" className="rounded" />
          Filterable
        </label>
      </div>

      {state?.message && <p className="text-sm text-red-600">{state.message}</p>}
      <Success show={state?.success} />

      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
      >
        {pending ? 'Adding…' : 'Add attribute'}
      </button>
    </form>
  );
}

export function AttributeRowForm({
  attribute,
}: {
  attribute: AttributeDefinition & { options: SelectOption[] };
}) {
  const [state, action, pending] = useActionState<CatalogFormState, FormData>(
    updateAttributeAction,
    null,
  );

  const isSelect =
    attribute.dataType === 'select' || attribute.dataType === 'multi_select';

  return (
    <div className="rounded-md border border-gray-200 bg-white p-4">
      <form
        action={action}
        key={`${attribute.id}:${attribute.required}:${attribute.visible}:${attribute.filterable}:${attribute.archived}`}
        className="flex flex-col gap-3"
      >
        <input type="hidden" name="attributeId" value={attribute.id} />

        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-xs text-gray-500">
              Label <span className="text-gray-500">(key: {attribute.key})</span>
            </label>
            <input
              name="label"
              type="text"
              defaultValue={attribute.label}
              className="rounded-md border border-gray-300 px-3 py-1.5 text-sm"
            />
          </div>
          <span className="rounded bg-gray-100 px-2 py-1 text-xs text-gray-600">
            {DATA_TYPE_LABELS[attribute.dataType] ?? attribute.dataType}
            {attribute.unit ? ` · ${attribute.unit}` : ''}
          </span>
          {attribute.archived && (
            <span className="rounded bg-amber-100 px-2 py-1 text-xs text-amber-700">
              Archived
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="required"
              defaultChecked={attribute.required}
              className="rounded"
            />
            Required
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="visible"
              defaultChecked={attribute.visible}
              className="rounded"
            />
            Visible
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="filterable"
              defaultChecked={attribute.filterable}
              className="rounded"
            />
            Filterable
          </label>
        </div>

        <Errors errors={state?.errors?.label} />
        {state?.message && <p className="text-sm text-red-600">{state.message}</p>}
        <Success show={state?.success} />

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={pending}
            className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
          >
            {pending ? 'Saving…' : 'Save'}
          </button>
          <form action={archiveAttributeAction} className="inline">
            <input type="hidden" name="attributeId" value={attribute.id} />
            <input
              type="hidden"
              name="archived"
              value={attribute.archived ? 'false' : 'true'}
            />
            <button
              type="submit"
              className="text-sm text-red-600 hover:underline"
            >
              {attribute.archived ? 'Restore' : 'Archive'}
            </button>
          </form>
        </div>
      </form>

      {isSelect && <OptionManager attribute={attribute} />}
    </div>
  );
}

function OptionManager({
  attribute,
}: {
  attribute: AttributeDefinition & { options: SelectOption[] };
}) {
  const [addState, addAction, addPending] = useActionState<
    CatalogFormState,
    FormData
  >(addOptionAction, null);

  return (
    <div className="mt-4 border-t border-gray-100 pt-3">
      <p className="mb-2 text-xs font-medium text-gray-500">Options</p>
      <ul className="mb-3 flex flex-col gap-1">
        {attribute.options.map((option) => (
          <li
            key={option.id}
            className="flex items-center justify-between text-sm"
          >
            <span className={option.archived ? 'text-gray-500 line-through' : ''}>
              {option.label}
              <span className="ml-2 text-xs text-gray-500">{option.value}</span>
            </span>
            <form action={archiveOptionAction}>
              <input type="hidden" name="optionId" value={option.id} />
              <input
                type="hidden"
                name="archived"
                value={option.archived ? 'false' : 'true'}
              />
              <button type="submit" className="text-xs text-red-600 hover:underline">
                {option.archived ? 'Restore' : 'Archive'}
              </button>
            </form>
          </li>
        ))}
        {attribute.options.length === 0 && (
          <li className="text-sm text-gray-500">No options yet.</li>
        )}
      </ul>

      <form action={addAction} className="flex items-end gap-2">
        <input type="hidden" name="attributeId" value={attribute.id} />
        <input
          name="label"
          type="text"
          required
          placeholder="New option"
          className="rounded-md border border-gray-300 px-3 py-1.5 text-sm"
        />
        <button
          type="submit"
          disabled={addPending}
          className="rounded-md border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-50 disabled:opacity-50"
        >
          {addPending ? 'Adding…' : 'Add option'}
        </button>
        <Errors errors={addState?.errors?.label} />
        {addState?.message && (
          <p className="text-sm text-red-600">{addState.message}</p>
        )}
      </form>
    </div>
  );
}
