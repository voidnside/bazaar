'use client';

import { useActionState } from 'react';
import type { MerchantAccount, Store, StoreSettings } from '@/db/schema';
import {
  activateStoreAction,
  createAccountAction,
  createStoreAction,
  switchAccountAction,
  updateStoreAction,
  type StoreFormState,
} from '@/modules/stores/actions';
import { SUPPORTED_CURRENCIES } from '@/modules/catalog/money';
import { fromMinorUnits } from '@/modules/catalog/money';

function ErrorList({ errors }: { errors?: string[] }) {
  if (!errors?.length) return null;
  return (
    <p className="text-sm text-red-600" role="alert">
      {errors[0]}
    </p>
  );
}

export function CreateAccountForm() {
  const [state, action, pending] = useActionState<
    StoreFormState,
    FormData
  >(createAccountAction, null);

  return (
    <form action={action} className="flex w-full max-w-sm flex-col gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor="account-name" className="text-sm font-medium">
          Merchant account name
        </label>
        <input
          id="account-name"
          name="name"
          type="text"
          required
          placeholder="Acme Goods LLC"
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
        <ErrorList errors={state?.errors?.name} />
      </div>
      {state?.message && (
        <p className="text-sm text-red-600" role="alert">
          {state.message}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
      >
        {pending ? 'Creating…' : 'Create merchant account'}
      </button>
    </form>
  );
}

export function AccountChooser({ accounts }: { accounts: MerchantAccount[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {accounts.map((account) => (
        <li key={account.id}>
          <form action={switchAccountAction} className="inline">
            <input type="hidden" name="accountId" value={account.id} />
            <button
              type="submit"
              className="rounded-md border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50"
            >
              Continue as {account.name}
            </button>
          </form>
        </li>
      ))}
    </ul>
  );
}

export function CreateStoreForm() {
  const [state, action, pending] = useActionState<
    StoreFormState,
    FormData
  >(createStoreAction, null);

  return (
    <form action={action} className="flex w-full max-w-sm flex-col gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor="store-name" className="text-sm font-medium">
          Store name
        </label>
        <input
          id="store-name"
          name="name"
          type="text"
          required
          placeholder="Northwind Apparel"
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
        <ErrorList errors={state?.errors?.name} />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="store-slug" className="text-sm font-medium">
          Slug
        </label>
        <input
          id="store-slug"
          name="slug"
          type="text"
          required
          pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
          placeholder="northwind-apparel"
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
        <p className="text-xs text-gray-500">
          Lowercase letters, numbers, hyphens. Used in your store URL.
        </p>
        <ErrorList errors={state?.errors?.slug} />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="store-currency" className="text-sm font-medium">
          Currency
        </label>
        <select
          id="store-currency"
          name="currency"
          defaultValue="USD"
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        >
          {SUPPORTED_CURRENCIES.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
        <p className="text-xs text-gray-500">
          Fixed for this store; prices are entered in this currency.
        </p>
        <ErrorList errors={state?.errors?.currency} />
      </div>
      {state?.message && (
        <p className="text-sm text-red-600" role="alert">
          {state.message}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
      >
        {pending ? 'Creating…' : 'Create store'}
      </button>
    </form>
  );
}

export function ActivateStoreButton({
  store,
  active,
}: {
  store: Store;
  active: boolean;
}) {
  if (active) {
    return (
      <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-medium text-green-700">
        Active store
      </span>
    );
  }
  return (
    <form action={activateStoreAction}>
      <input type="hidden" name="storeId" value={store.id} />
      <button
        type="submit"
        className="rounded-md border border-gray-300 px-3 py-1 text-xs font-medium hover:bg-gray-50"
      >
        Make active
      </button>
    </form>
  );
}

export function StoreSettingsForm({
  store,
  settings,
}: {
  store: Store;
  settings: StoreSettings | null;
}) {
  const [state, action, pending] = useActionState<
    StoreFormState,
    FormData
  >(updateStoreAction, null);

  return (
    <form action={action} className="flex w-full max-w-md flex-col gap-4">
      <input type="hidden" name="storeId" value={store.id} />

      <div className="flex flex-col gap-1">
        <label htmlFor="settings-name" className="text-sm font-medium">
          Store name
        </label>
        <input
          id="settings-name"
          name="name"
          type="text"
          required
          defaultValue={store.name}
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
        <ErrorList errors={state?.errors?.name} />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="settings-slug" className="text-sm font-medium">
          Slug
        </label>
        <input
          id="settings-slug"
          name="slug"
          type="text"
          required
          defaultValue={store.slug}
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
        <ErrorList errors={state?.errors?.slug} />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="settings-logo" className="text-sm font-medium">
          Logo URL
        </label>
        <input
          id="settings-logo"
          name="logoUrl"
          type="url"
          defaultValue={settings?.logoUrl ?? ''}
          placeholder="https://example.com/logo.png"
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
        <ErrorList errors={state?.errors?.logoUrl} />
      </div>

      <div className="flex gap-4">
        <div className="flex flex-col gap-1">
          <label htmlFor="settings-primary" className="text-sm font-medium">
            Primary color
          </label>
          <input
            id="settings-primary"
            name="colorPrimary"
            type="color"
            defaultValue={settings?.colorPrimary ?? '#111827'}
            className="h-9 w-20 rounded-md border border-gray-300"
          />
          <ErrorList errors={state?.errors?.colorPrimary} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="settings-accent" className="text-sm font-medium">
            Accent color
          </label>
          <input
            id="settings-accent"
            name="colorAccent"
            type="color"
            defaultValue={settings?.colorAccent ?? '#2563eb'}
            className="h-9 w-20 rounded-md border border-gray-300"
          />
          <ErrorList errors={state?.errors?.colorAccent} />
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="settings-shipping" className="text-sm font-medium">
          Flat shipping rate ({store.currency})
        </label>
        <input
          id="settings-shipping"
          name="shippingAmount"
          type="text"
          inputMode="decimal"
          defaultValue={fromMinorUnits(
            settings?.shippingAmount ?? 0,
            store.currency,
          )}
          placeholder="0.00"
          className="w-32 rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
        <p className="text-xs text-gray-500">
          Applied to orders with physical items; 0 means free shipping (ADR
          0012).
        </p>
        <ErrorList errors={state?.errors?.shippingAmount} />
      </div>

      {state?.message && (
        <p className="text-sm text-red-600" role="alert">
          {state.message}
        </p>
      )}
      {state?.success && (
        <p className="text-sm text-green-600" role="status">
          Settings saved.
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
      >
        {pending ? 'Saving…' : 'Save settings'}
      </button>

      <p className="text-xs text-gray-500">
        Storefront URL: /stores/{store.slug}
        <span className="text-gray-400"> (storefront ships in Phase 3)</span>
      </p>
    </form>
  );
}
