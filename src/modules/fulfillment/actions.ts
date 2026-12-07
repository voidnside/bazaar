'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireUser } from '@/modules/identity/session';
import { resolveActiveAccount } from '@/modules/merchant-accounts/active-account';
import { resolveActiveStore } from '@/modules/stores/active-store';
import { NotFoundError } from '@/modules/catalog/errors';
import {
  InvalidTransitionError,
  markLineFulfilled,
  refundOrder,
} from '@/modules/fulfillment/service';

export type FulfillmentFormState = {
  message?: string;
  success?: boolean;
} | null;

async function requireOrderContext() {
  const session = await requireUser();
  const ctx = await resolveActiveAccount(session.user.id);
  if (!ctx) return null;

  const storeRow = await resolveActiveStore(ctx);
  if (!storeRow) return null;

  return { ctx, storeRow };
}

function stateFromError(error: unknown): FulfillmentFormState {
  if (
    error instanceof NotFoundError ||
    error instanceof InvalidTransitionError
  ) {
    return { message: error.message };
  }
  throw error;
}

export async function fulfillLineAction(
  _prev: FulfillmentFormState,
  formData: FormData,
): Promise<FulfillmentFormState> {
  const context = await requireOrderContext();
  if (!context) return { message: 'Select an active store first' };

  const orderId = z.string().min(1).safeParse(formData.get('orderId'));
  const lineId = z.string().min(1).safeParse(formData.get('lineId'));
  if (!orderId.success || !lineId.success) {
    return { message: 'Missing order line' };
  }

  const tracking = z
    .string()
    .trim()
    .max(80)
    .safeParse(formData.get('trackingNumber') ?? '');

  try {
    await markLineFulfilled(
      context.ctx,
      context.storeRow.id,
      orderId.data,
      lineId.data,
      tracking.success && tracking.data ? tracking.data : null,
    );
  } catch (error) {
    return stateFromError(error);
  }

  revalidatePath(`/dashboard/orders/${orderId.data}`);
  revalidatePath('/dashboard/orders');
  return { success: true, message: 'Line marked as fulfilled' };
}

export async function refundOrderAction(
  _prev: FulfillmentFormState,
  formData: FormData,
): Promise<FulfillmentFormState> {
  const context = await requireOrderContext();
  if (!context) return { message: 'Select an active store first' };

  const orderId = z.string().min(1).safeParse(formData.get('orderId'));
  if (!orderId.success) return { message: 'Missing order' };

  try {
    const refunded = await refundOrder(
      context.ctx,
      context.storeRow.id,
      orderId.data,
    );
    if (!refunded) {
      return { message: 'Only paid orders can be refunded' };
    }
  } catch (error) {
    return stateFromError(error);
  }

  revalidatePath(`/dashboard/orders/${orderId.data}`);
  revalidatePath('/dashboard/orders');
  return { success: true, message: 'Order refunded and stock restocked' };
}
