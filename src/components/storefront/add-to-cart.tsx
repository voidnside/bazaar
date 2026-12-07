'use client';

import { useActionState } from 'react';
import {
  addToCartAction,
  type CartFormState,
} from '@/modules/storefront/actions';

export function AddToCartButton({
  storeSlug,
  variantId,
  disabled,
}: {
  storeSlug: string;
  variantId: string;
  disabled: boolean;
}) {
  const [state, action, pending] = useActionState<CartFormState, FormData>(
    addToCartAction,
    null,
  );

  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="storeSlug" value={storeSlug} />
      <input type="hidden" name="variantId" value={variantId} />
      <input
        type="number"
        name="quantity"
        defaultValue={1}
        min={1}
        max={999}
        className="w-16 rounded-md border border-gray-300 px-2 py-1.5 text-sm"
        disabled={disabled}
      />
      <button
        type="submit"
        disabled={disabled || pending}
        className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
      >
        {pending ? 'Adding…' : 'Add to cart'}
      </button>
      {state?.error && (
        <span className="text-sm text-red-600" role="alert">
          {state.error}
        </span>
      )}
      {state?.success && (
        <span className="text-sm text-green-600" role="status">
          {state.message}
        </span>
      )}
    </form>
  );
}
