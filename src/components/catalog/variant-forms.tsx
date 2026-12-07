'use client';

import { useActionState, useState } from 'react';
import {
  addVariantAction,
  removeImageAction,
  updateVariantAction,
  uploadFileAction,
  uploadImageAction,
  type CatalogFormState,
} from '@/modules/catalog/actions';
import { fromMinorUnits } from '@/modules/catalog/money';
import type { MediaAsset, Variant, VariantAxis } from '@/db/schema';

function Errors({ errors }: { errors?: string[] }) {
  if (!errors?.length) return null;
  return (
    <p className="text-sm text-red-600" role="alert">
      {errors[0]}
    </p>
  );
}

export function VariantRowForm({
  variant,
  currency,
  productId,
  file,
}: {
  variant: Variant;
  currency: string;
  productId: string;
  file: MediaAsset | null;
}) {
  const [state, action, pending] = useActionState<CatalogFormState, FormData>(
    updateVariantAction,
    null,
  );

  const combinationText =
    Object.entries(variant.combination)
      .map(([name, value]) => `${name}: ${value}`)
      .join(' · ') || 'Default';

  return (
    <li className="rounded-md border border-gray-200 bg-white p-4">
      {/* Key includes active so the uncontrolled checkbox remounts when the
          server-side state changes (regeneration, other sessions). */}
      <form
        action={action}
        key={`${variant.id}:${variant.active}`}
        className="flex flex-col gap-3"
      >
        <input type="hidden" name="variantId" value={variant.id} />
        <input type="hidden" name="productId" value={productId} />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium">{combinationText}</span>
          {!variant.active && (
            <span className="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
              Disabled
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-xs text-gray-500">SKU</label>
            <input
              name="sku"
              type="text"
              required
              defaultValue={variant.sku}
              className="w-44 rounded-md border border-gray-300 px-3 py-1.5 text-sm"
            />
            <Errors errors={state?.errors?.sku} />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs text-gray-500">Price ({currency})</label>
            <input
              name="price"
              type="text"
              required
              defaultValue={fromMinorUnits(variant.priceAmount, currency)}
              className="w-28 rounded-md border border-gray-300 px-3 py-1.5 text-sm"
            />
            <Errors errors={state?.errors?.price} />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs text-gray-500">Fulfillment</label>
            <select
              name="fulfillmentMode"
              defaultValue={variant.fulfillmentMode}
              className="rounded-md border border-gray-300 px-3 py-1.5 text-sm"
            >
              <option value="physical">Physical</option>
              <option value="digital">Digital</option>
            </select>
          </div>

          {variant.fulfillmentMode === 'physical' && (
            <div className="flex flex-col gap-1">
              <label className="text-xs text-gray-500">Stock</label>
              <input
                name="stock"
                type="text"
                inputMode="numeric"
                defaultValue={variant.stock ?? 0}
                className="w-24 rounded-md border border-gray-300 px-3 py-1.5 text-sm"
              />
              <Errors errors={state?.errors?.stock} />
            </div>
          )}

          <label className="flex items-end gap-2 pb-1.5 text-sm">
            <input
              type="checkbox"
              name="active"
              defaultChecked={variant.active}
              className="rounded"
            />
            Sellable
          </label>
        </div>

        {state?.message && (
          <p className="text-sm text-red-600" role="alert">
            {state.message}
          </p>
        )}
        {state?.success && (
          <p className="text-sm text-green-600" role="status">
            Variant saved.
          </p>
        )}

        <button
          type="submit"
          disabled={pending}
          className="self-start rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
        >
          {pending ? 'Saving…' : 'Save variant'}
        </button>
      </form>

      <div className="mt-3 border-t border-gray-100 pt-3">
        <p className="mb-2 text-xs text-gray-500">
          Digital file{' '}
          {file ? (
            <a
              href={`/api/files/${file.id}`}
              className="text-blue-600 hover:underline"
            >
              {file.originalName}
            </a>
          ) : (
            <span>(none uploaded)</span>
          )}
        </p>
        <form action={uploadFileAction} className="flex items-center gap-2">
          <input type="hidden" name="variantId" value={variant.id} />
          <input type="hidden" name="productId" value={productId} />
          <input
            name="file"
            type="file"
            required
            className="text-xs file:rounded file:border-0 file:bg-gray-100 file:px-2 file:py-1 file:text-xs"
          />
          <button
            type="submit"
            className="rounded-md border border-gray-300 px-2 py-1 text-xs hover:bg-gray-50"
          >
            Upload
          </button>
        </form>
      </div>
    </li>
  );
}

export function AddVariantForm({
  productId,
  axes,
  currency,
}: {
  productId: string;
  axes: VariantAxis[];
  currency: string;
}) {
  const [state, action, pending] = useActionState<CatalogFormState, FormData>(
    addVariantAction,
    null,
  );
  const [combo, setCombo] = useState<Record<string, string>>({});

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="productId" value={productId} />
      <input
        type="hidden"
        name="combinationJson"
        value={JSON.stringify(combo)}
      />

      {axes.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {axes.map((axis) => (
            <div key={axis.id} className="flex flex-col gap-1">
              <label className="text-xs text-gray-500">{axis.name}</label>
              <input
                type="text"
                value={combo[axis.name] ?? ''}
                onChange={(event) =>
                  setCombo((current) => ({
                    ...current,
                    [axis.name]: event.target.value,
                  }))
                }
                placeholder={axis.values[0] ?? ''}
                list={`axis-values-${axis.id}`}
                className="w-32 rounded-md border border-gray-300 px-3 py-1.5 text-sm"
              />
              <datalist id={`axis-values-${axis.id}`}>
                {axis.values.map((value) => (
                  <option key={value} value={value} />
                ))}
              </datalist>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <div className="flex flex-col gap-1">
          <label className="text-xs text-gray-500">SKU</label>
          <input
            name="sku"
            type="text"
            required
            placeholder="manual-sku"
            className="w-44 rounded-md border border-gray-300 px-3 py-1.5 text-sm"
          />
          <Errors errors={state?.errors?.sku} />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-gray-500">Price ({currency})</label>
          <input
            name="price"
            type="text"
            required
            placeholder="0.00"
            className="w-28 rounded-md border border-gray-300 px-3 py-1.5 text-sm"
          />
          <Errors errors={state?.errors?.price} />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-gray-500">Fulfillment</label>
          <select
            name="fulfillmentMode"
            defaultValue="physical"
            className="rounded-md border border-gray-300 px-3 py-1.5 text-sm"
          >
            <option value="physical">Physical</option>
            <option value="digital">Digital</option>
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-gray-500">Stock</label>
          <input
            name="stock"
            type="text"
            inputMode="numeric"
            defaultValue="0"
            className="w-24 rounded-md border border-gray-300 px-3 py-1.5 text-sm"
          />
        </div>
      </div>

      {state?.message && (
        <p className="text-sm text-red-600" role="alert">
          {state.message}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
      >
        {pending ? 'Adding…' : 'Add manual variant'}
      </button>
    </form>
  );
}

export function ImageSection({
  productId,
  images,
}: {
  productId: string;
  images: { image: { id: string }; asset: MediaAsset }[];
}) {
  return (
    <div className="flex flex-col gap-3">
      <form action={uploadImageAction} className="flex items-center gap-2">
        <input type="hidden" name="productId" value={productId} />
        <input
          name="file"
          type="file"
          accept="image/*"
          required
          className="text-sm file:rounded file:border-0 file:bg-gray-100 file:px-3 file:py-1.5 file:text-sm"
        />
        <button
          type="submit"
          className="rounded-md border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-50"
        >
          Upload image
        </button>
      </form>

      {images.length > 0 ? (
        <ul className="flex flex-wrap gap-3">
          {images.map(({ image, asset }) => (
            <li
              key={image.id}
              className="flex flex-col items-center gap-1 rounded-md border border-gray-200 bg-white p-2"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/media/${asset.id}`}
                alt={asset.originalName}
                className="h-24 w-24 rounded object-cover"
              />
              <form action={removeImageAction}>
                <input type="hidden" name="imageId" value={image.id} />
                <input type="hidden" name="productId" value={productId} />
                <button
                  type="submit"
                  className="text-xs text-red-600 hover:underline"
                >
                  Remove
                </button>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-gray-500">No images yet.</p>
      )}
    </div>
  );
}
