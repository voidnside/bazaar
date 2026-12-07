import { and, eq, isNull, sql } from 'drizzle-orm';
import { db } from '@/db/client';
import {
  connectedPaymentAccount,
  entitlement,
  order,
  orderLine,
  payment,
  store,
  variant,
} from '@/db/schema';
import { NotFoundError } from '@/modules/catalog/errors';
import type { MembershipContext } from '@/modules/merchant-accounts/service';
import { requireStore } from '@/modules/stores/service';
import { getPaymentProvider } from '@/modules/payments/provider';
import {
  sendOrderFulfilledEmail,
  sendOrderRefundedEmail,
} from '@/modules/email/notifications';

/**
 * Merchant fulfillment operations (MVP Phase 5): order views, manual
 * line-level fulfillment with tracking, and full refunds with auto-restock
 * (ADR 0014).
 */

export class InvalidTransitionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidTransitionError';
  }
}

async function requireOrder(
  ctx: MembershipContext,
  storeId: string,
  orderId: string,
) {
  await requireStore(ctx, storeId);
  const [orderRow] = await db
    .select()
    .from(order)
    .where(and(eq(order.id, orderId), eq(order.storeId, storeId)))
    .limit(1);
  if (!orderRow) throw new NotFoundError('Order not found');
  return orderRow;
}

export async function listOrders(
  ctx: MembershipContext,
  storeId: string,
  options: { state?: string } = {},
) {
  await requireStore(ctx, storeId);

  const rows = await db
    .select({ order })
    .from(order)
    .where(
      options.state
        ? and(eq(order.storeId, storeId), eq(order.state, options.state))
        : eq(order.storeId, storeId),
    );

  const results = [];
  for (const row of rows) {
    const lines = await db
      .select()
      .from(orderLine)
      .where(eq(orderLine.orderId, row.order.id));
    results.push({ order: row.order, lines });
  }

  // Newest first.
  return results.sort(
    (a, b) => b.order.createdAt.getTime() - a.order.createdAt.getTime(),
  );
}

export async function getOrderDetail(
  ctx: MembershipContext,
  storeId: string,
  orderId: string,
) {
  const orderRow = await requireOrder(ctx, storeId, orderId);

  const [lines, paymentRows] = await Promise.all([
    db.select().from(orderLine).where(eq(orderLine.orderId, orderId)),
    db.select().from(payment).where(eq(payment.orderId, orderId)),
  ]);

  return { order: orderRow, lines, payment: paymentRows[0] ?? null };
}

/**
 * Mark one physical line fulfilled with an optional tracking number. When all
 * physical lines are fulfilled, a shipping email goes to the buyer (D-012).
 */
export async function markLineFulfilled(
  ctx: MembershipContext,
  storeId: string,
  orderId: string,
  lineId: string,
  trackingNumber: string | null,
): Promise<typeof orderLine.$inferSelect> {
  const orderRow = await requireOrder(ctx, storeId, orderId);

  if (orderRow.state !== 'paid') {
    throw new InvalidTransitionError('Only paid orders can be fulfilled');
  }

  const [line] = await db
    .select()
    .from(orderLine)
    .where(and(eq(orderLine.id, lineId), eq(orderLine.orderId, orderId)))
    .limit(1);
  if (!line) throw new NotFoundError('Order line not found');
  if (line.fulfillmentMode !== 'physical') {
    throw new InvalidTransitionError('Digital lines fulfill on payment');
  }
  if (line.fulfillmentState === 'fulfilled') {
    throw new InvalidTransitionError('Line is already fulfilled');
  }

  const [updated] = await db
    .update(orderLine)
    .set({
      fulfillmentState: 'fulfilled',
      trackingNumber: trackingNumber?.trim() || null,
    })
    .where(eq(orderLine.id, lineId))
    .returning();
  if (!updated) throw new NotFoundError('Order line not found');

  // Email once every physical line is fulfilled.
  const allLines = await db
    .select()
    .from(orderLine)
    .where(eq(orderLine.orderId, orderId));
  const physical = allLines.filter((l) => l.fulfillmentMode === 'physical');
  const allFulfilled = physical.every((l) => l.fulfillmentState === 'fulfilled');

  if (allFulfilled) {
    const [storeRow] = await db
      .select({ name: store.name, slug: store.slug })
      .from(store)
      .where(eq(store.id, storeId))
      .limit(1);
    if (storeRow) {
      await sendOrderFulfilledEmail(
        orderRow,
        allLines,
        storeRow,
        physical
          .map((l) => l.trackingNumber)
          .filter((t): t is string => Boolean(t)),
      );
    }
  }

  return updated;
}

/**
 * Full refund: paid → refunded, physical stock restocked automatically,
 * digital entitlements revoked, provider refund issued (ADR 0014).
 * Idempotent through the state transition.
 */
export async function refundOrder(
  ctx: MembershipContext,
  storeId: string,
  orderId: string,
): Promise<boolean> {
  const orderRow = await requireOrder(ctx, storeId, orderId);

  const result = await db.transaction(async (tx) => {
    const [locked] = await tx
      .select()
      .from(order)
      .where(eq(order.id, orderId))
      .for('update');
    if (!locked || locked.state !== 'paid') return false;

    const lines = await tx
      .select()
      .from(orderLine)
      .where(eq(orderLine.orderId, orderId));

    // Auto-restock physical lines exactly once (state transition guards it).
    for (const line of lines) {
      if (line.fulfillmentMode !== 'physical' || !line.variantId) continue;
      await tx
        .update(variant)
        .set({ stock: sql`${variant.stock} + ${line.quantity}` })
        .where(eq(variant.id, line.variantId));
    }

    // Revoke digital entitlements.
    for (const line of lines) {
      await tx
        .update(entitlement)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(entitlement.orderLineId, line.id),
            isNull(entitlement.revokedAt),
          ),
        );
    }

    await tx
      .update(order)
      .set({ state: 'refunded', updatedAt: new Date() })
      .where(eq(order.id, orderId));

    await tx
      .update(payment)
      .set({ status: 'refunded', updatedAt: new Date() })
      .where(eq(payment.orderId, orderId));

    return true;
  });

  if (!result) return false;

  // Provider-side refund (dev: simulated; Stripe: real API call).
  const [paymentRow] = await db
    .select()
    .from(payment)
    .where(eq(payment.orderId, orderId))
    .limit(1);

  const [storeRowRaw] = await db
    .select({ name: store.name, slug: store.slug, accountId: store.accountId })
    .from(store)
    .where(eq(store.id, storeId))
    .limit(1);

  const [connected] = await db
    .select()
    .from(connectedPaymentAccount)
    .where(eq(connectedPaymentAccount.accountId, storeRowRaw?.accountId ?? ''))
    .limit(1);

  if (paymentRow?.checkoutSessionId && connected) {
    try {
      await getPaymentProvider().refund({
        providerSessionId: paymentRow.checkoutSessionId,
        connectedAccountId: connected.providerAccountId,
        amount: orderRow.totalAmount,
        currency: orderRow.currency.toLowerCase(),
      });
    } catch (error) {
      // The local refund stands; log the provider mismatch for ops.
      console.error('Provider refund failed', error);
    }
  }

  if (storeRowRaw) {
    await sendOrderRefundedEmail(orderRow, {
      name: storeRowRaw.name,
      slug: storeRowRaw.slug,
    });
  }

  return true;
}
