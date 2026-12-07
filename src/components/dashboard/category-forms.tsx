'use client';

import { useActionState } from 'react';
import {
  createCategoryAction,
  deleteCategoryAction,
  renameCategoryAction,
  type CategoryFormState,
} from '@/modules/categories/actions';
import type { Category } from '@/db/schema';
import { flattenCategories } from '@/modules/categories/tree';

function Errors({ errors }: { errors?: string[] }) {
  if (!errors?.length) return null;
  return (
    <p className="text-sm text-red-600" role="alert">
      {errors[0]}
    </p>
  );
}

export function CreateCategoryForm({ categories }: { categories: Category[] }) {
  const [state, action, pending] = useActionState<CategoryFormState, FormData>(
    createCategoryAction,
    null,
  );
  const flat = flattenCategories(categories);

  return (
    <form action={action} className="flex w-full max-w-md flex-col gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor="cat-name" className="text-sm font-medium">
          Name
        </label>
        <input
          id="cat-name"
          name="name"
          type="text"
          required
          placeholder="Tops"
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
        <Errors errors={state?.errors?.name} />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="cat-slug" className="text-sm font-medium">
          Slug
        </label>
        <input
          id="cat-slug"
          name="slug"
          type="text"
          required
          pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
          placeholder="tops"
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
        <Errors errors={state?.errors?.slug} />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="cat-parent" className="text-sm font-medium">
          Parent <span className="text-gray-500">(optional)</span>
        </label>
        <select
          id="cat-parent"
          name="parentId"
          defaultValue=""
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        >
          <option value="">— none (top level) —</option>
          {flat.map(({ category, depth }) => (
            <option key={category.id} value={category.id}>
              {' '.repeat(depth)}
              {category.name}
            </option>
          ))}
        </select>
      </div>

      {state?.message && <p className="text-sm text-red-600">{state.message}</p>}
      {state?.success && (
        <p className="text-sm text-green-600" role="status">
          Category created.
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
      >
        {pending ? 'Creating…' : 'Create category'}
      </button>
    </form>
  );
}

export function CategoryRow({
  category,
  depth,
}: {
  category: Category;
  depth: number;
}) {
  const [renameState, renameAction, renamePending] = useActionState<
    CategoryFormState,
    FormData
  >(renameCategoryAction, null);
  const [deleteState, deleteAction, deletePending] = useActionState<
    CategoryFormState,
    FormData
  >(deleteCategoryAction, null);

  return (
    <li
      className="rounded-md border border-gray-200 bg-white p-3"
      style={{ marginLeft: depth * 24 }}
    >
      <div className="flex flex-wrap items-center gap-3">
        <form action={renameAction} className="flex items-center gap-2">
          <input type="hidden" name="categoryId" value={category.id} />
          <input
            name="name"
            type="text"
            defaultValue={category.name}
            className="w-44 rounded-md border border-gray-300 px-3 py-1.5 text-sm"
          />
          <button
            type="submit"
            disabled={renamePending}
            className="rounded-md border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-50 disabled:opacity-50"
          >
            {renamePending ? 'Saving…' : 'Rename'}
          </button>
        </form>

        <span className="text-xs text-gray-500">/{category.slug}</span>

        <form action={deleteAction} className="ml-auto">
          <input type="hidden" name="categoryId" value={category.id} />
          <button
            type="submit"
            disabled={deletePending}
            className="text-sm text-red-600 hover:underline disabled:opacity-50"
          >
            {deletePending ? 'Deleting…' : 'Delete'}
          </button>
        </form>
      </div>

      {renameState?.message && (
        <p className="mt-1 text-sm text-red-600">{renameState.message}</p>
      )}
      {renameState?.success && (
        <p className="mt-1 text-sm text-green-600">Renamed.</p>
      )}
      {deleteState?.message && (
        <p className="mt-1 text-sm text-red-600">{deleteState.message}</p>
      )}
    </li>
  );
}
