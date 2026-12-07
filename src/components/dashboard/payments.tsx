'use client';

import { useActionState } from 'react';
import {
  connectPaymentAction,
  type PaymentsFormState,
} from '@/modules/payments/actions';

export function ConnectPaymentButton() {
  const [state, action, pending] = useActionState<PaymentsFormState, FormData>(
    connectPaymentAction,
    null,
  );

  return (
    <div className="flex flex-col gap-2">
      <form action={action}>
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
        >
          {pending ? 'Connecting…' : 'Connect payment account'}
        </button>
      </form>
      {state?.message && (
        <p className="text-sm text-gray-600" role="status">
          {state.message}
        </p>
      )}
    </div>
  );
}
