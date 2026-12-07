'use client';

import { useActionState } from 'react';
import {
  fulfillLineAction,
  refundOrderAction,
  type FulfillmentFormState,
} from '@/modules/fulfillment/actions';

function Message({ state }: { state: FulfillmentFormState }) {
  if (!state) return null;
  if (state.success) {
    return (
      <p className="text-sm text-green-600" role="status">
        {state.message}
      </p>
    );
  }
  if (state.message) {
    return (
      <p className="text-sm text-red-600" role="alert">
        {state.message}
      </p>
    );
  }
  return null;
}

export function FulfillLineForm({
  orderId,
  lineId,
}: {
  orderId: string;
  lineId: string;
}) {
  const [state, action, pending] = useActionState<
    FulfillmentFormState,
    FormData
  >(fulfillLineAction, null);

  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="lineId" value={lineId} />
      <div className="flex items-center gap-2">
        <input
          name="trackingNumber"
          type="text"
          maxLength={80}
          placeholder="Tracking number (optional)"
          className="w-56 rounded-md border border-gray-300 px-3 py-1.5 text-sm"
        />
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-green-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-green-500 disabled:opacity-50"
        >
          {pending ? 'Marking…' : 'Mark fulfilled'}
        </button>
      </div>
      <Message state={state} />
    </form>
  );
}

export function RefundOrderButton({ orderId }: { orderId: string }) {
  const [state, action, pending] = useActionState<
    FulfillmentFormState,
    FormData
  >(refundOrderAction, null);

  return (
    <div className="flex flex-col gap-1">
      <form action={action}>
        <input type="hidden" name="orderId" value={orderId} />
        <button
          type="submit"
          disabled={pending}
          className="rounded-md border border-red-300 px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
        >
          {pending ? 'Refunding…' : 'Issue full refund'}
        </button>
      </form>
      <p className="text-xs text-gray-500">
        Restocks physical lines and revokes digital access.
      </p>
      <Message state={state} />
    </div>
  );
}
