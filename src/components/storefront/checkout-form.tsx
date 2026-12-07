'use client';

import { useActionState } from 'react';
import {
  checkoutAction,
  type CheckoutFormState,
} from '@/modules/checkout/actions';

function Errors({ errors }: { errors?: string[] }) {
  if (!errors?.length) return null;
  return (
    <p className="text-sm text-red-600" role="alert">
      {errors[0]}
    </p>
  );
}

export function CheckoutForm({
  storeSlug,
  hasPhysical,
}: {
  storeSlug: string;
  hasPhysical: boolean;
}) {
  const [state, action, pending] = useActionState<CheckoutFormState, FormData>(
    checkoutAction,
    null,
  );

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="storeSlug" value={storeSlug} />

      <div className="flex flex-col gap-1">
        <label htmlFor="buyerEmail" className="text-sm font-medium">
          Email
        </label>
        <input
          id="buyerEmail"
          name="buyerEmail"
          type="email"
          required
          autoComplete="email"
          placeholder="you@example.com"
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
        <Errors errors={state?.errors?.buyerEmail} />
        <p className="text-xs text-gray-500">
          Order status and download access are tied to this email.
        </p>
      </div>

      {hasPhysical && (
        <fieldset className="flex flex-col gap-3 border-t border-gray-200 pt-4">
          <legend className="text-sm font-medium text-gray-700">
            Shipping address
          </legend>

          <div className="flex flex-col gap-1">
            <label htmlFor="shippingName" className="text-sm">
              Full name
            </label>
            <input
              id="shippingName"
              name="shippingName"
              type="text"
              required
              autoComplete="name"
              className="rounded-md border border-gray-300 px-3 py-2 text-sm"
            />
            <Errors errors={state?.errors?.name} />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="shippingLine1" className="text-sm">
              Address
            </label>
            <input
              id="shippingLine1"
              name="shippingLine1"
              type="text"
              required
              autoComplete="address-line1"
              className="rounded-md border border-gray-300 px-3 py-2 text-sm"
            />
            <Errors errors={state?.errors?.line1} />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="shippingLine2" className="text-sm">
              Apartment, suite, etc. <span className="text-gray-500">(optional)</span>
            </label>
            <input
              id="shippingLine2"
              name="shippingLine2"
              type="text"
              autoComplete="address-line2"
              className="rounded-md border border-gray-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="shippingCity" className="text-sm">
                City
              </label>
              <input
                id="shippingCity"
                name="shippingCity"
                type="text"
                required
                autoComplete="address-level2"
                className="rounded-md border border-gray-300 px-3 py-2 text-sm"
              />
              <Errors errors={state?.errors?.city} />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="shippingPostalCode" className="text-sm">
                Postal code
              </label>
              <input
                id="shippingPostalCode"
                name="shippingPostalCode"
                type="text"
                required
                autoComplete="postal-code"
                className="rounded-md border border-gray-300 px-3 py-2 text-sm"
              />
              <Errors errors={state?.errors?.postalCode} />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="shippingCountry" className="text-sm">
                Country
              </label>
              <input
                id="shippingCountry"
                name="shippingCountry"
                type="text"
                required
                maxLength={2}
                placeholder="US"
                autoComplete="country"
                className="rounded-md border border-gray-300 px-3 py-2 text-sm uppercase"
              />
              <Errors errors={state?.errors?.country} />
            </div>
          </div>
        </fieldset>
      )}

      {state?.message && (
        <p className="text-sm text-red-600" role="alert">
          {state.message}
        </p>
      )}
      {Object.entries(state?.errors ?? {})
        .filter(([key]) => !['buyerEmail', 'name', 'line1', 'city', 'postalCode', 'country'].includes(key))
        .map(([key, messages]) => (
          <p key={key} className="text-sm text-red-600" role="alert">
            {messages[0]}
          </p>
        ))}

      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
      >
        {pending ? 'Redirecting to payment…' : 'Continue to payment'}
      </button>
    </form>
  );
}
