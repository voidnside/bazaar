import { randomUUID } from 'node:crypto';
import { and, eq, lt, sql } from 'drizzle-orm';
import { db } from '@/db/client';
import {
  cart,
  cartLine,
  connectedPaymentAccount,
  entitlement,
  order,
  orderLine,
  payment,
  product,
  store,
  storeSettings,
  variant,
  variantFile,
} from '@/db/schema';
import { NotFoundError, ValidationError } from '@/modules/catalog/errors';
import { getStoreBySlug } from '@/modules/storefront/service';
import { getPaymentProvider } from '@/modules/payments/provider';
import { sendOrderPaidEmail } from '@/modules/email/notifications';

/**
 * Order creation and state transitions (checkout-flow.md).
 * The ONLY path to `paid` is a verified webhook; redirects never mutate
 * order state (MVP Phase 4 acceptance).
 */

export class InsufficientStockError extends Error {
  constructor(public readonly productName: string) {
    super(`Not enough stock for ${productName}`);
    this.name = 'InsufficientStockError';
  }
}

export class PaymentNotConnectedError extends Error {
  constructor() {
    super('Connect a payment account before accepting checkouts');
    this.name = 'PaymentNotConnectedError';
  }
}

export type ShippingInput = {
  name: string;
  line1: string;
  line2?: string;
  city: string;
  postalCode: string;
  country: string;
};

export type CreateOrderResult = {
  order: typeof order.$inferSelect;
  checkoutUrl: string;
};

function expiryDate(): Date {
  const minutes = Number(process.env.ORDER_EXPIRY_MINUTES ?? 30);
  return new Date(Date.now() + minutes * 60 * 1000);
}

function variantLabel(combination: Record<string, string>): string {
  const entries = Object.entries(combination);
  if (entries.length === 0) return 'Standard';
  return entries.map(([name, value]) => `${name}: ${value}`).join(' · ');
}

/**
 * Checkout transition: revalidate cart → snapshot → guard-decrement stock →
 * create pending order → create provider checkout session.
 */
export async function createOrderFromCart(
  storeSlug: string,
  cartToken: string | null,
  input: { buyerEmail: string | null; shipping: ShippingInput | null },
): Promise<CreateOrderResult> {
  const storeRow = await getStoreBySlug(storeSlug);
  if (!storeRow) throw new NotFoundError('Store not found');
  if (!cartToken) throw new ValidationError({ cart: ['Your cart is empty'] });

  const [activeCart] = await db
    .select()
    .from(cart)
    .where(and(eq(cart.storeId, storeRow.id), eq(cart.token, cartToken)))
    .limit(1);
  if (!activeCart) throw new ValidationError({ cart: ['Your cart is empty'] });

  const lines = await db
    .select({ line: cartLine, variant, product })
    .from(cartLine)
    .innerJoin(variant, eq(cartLine.variantId, variant.id))
    .innerJoin(product, eq(variant.productId, product.id))
    .where(eq(cartLine.cartId, activeCart.id));

  if (lines.length === 0) {
    throw new ValidationError({ cart: ['Your cart is empty'] });
  }

  // Revalidate every line against current catalog state before checkout.
  for (const entry of lines) {
    if (!entry.variant.active || entry.product.publicationState !== 'published') {
      throw new ValidationError({
        cart: [`${entry.product.name} is no longer available`],
      });
    }
    if (
      entry.variant.fulfillmentMode === 'physical' &&
      entry.variant.stock !== null &&
      entry.line.quantity > entry.variant.stock
    ) {
      throw new ValidationError({
        cart: [
          entry.variant.stock <= 0
            ? `${entry.product.name} is out of stock`
            : `Only ${entry.variant.stock} left of ${entry.product.name}`,
        ],
      });
    }
  }

  const hasPhysical = lines.some(
    (entry) => entry.variant.fulfillmentMode === 'physical',
  );
  if (hasPhysical && !input.shipping) {
    throw new ValidationError({ shipping: ['Shipping address is required'] });
  }

  // One connected payment account per merchant account (ADR 0004).
  const [connected] = await db
    .select()
    .from(connectedPaymentAccount)
    .where(eq(connectedPaymentAccount.accountId, storeRow.accountId))
    .limit(1);
  if (!connected || connected.status !== 'active') {
    throw new PaymentNotConnectedError();
  }

  const [settings] = await db
    .select()
    .from(storeSettings)
    .where(eq(storeSettings.storeId, storeRow.id))
    .limit(1);

  const shippingAmount =
    hasPhysical && settings ? settings.shippingAmount : 0;
  const subtotalAmount = lines.reduce(
    (sum, entry) => sum + entry.variant.priceAmount * entry.line.quantity,
    0,
  );
  const totalAmount = subtotalAmount + shippingAmount;

  const orderId = randomUUID();
  const orderToken = randomUUID();

  // Create the pending order, snapshot lines, and guard-decrement stock.
  const created = await db.transaction(async (tx) => {
    for (const entry of lines) {
      if (entry.variant.fulfillmentMode !== 'physical') continue;
      const decremented = await tx
        .update(variant)
        .set({ stock: sql`${variant.stock} - ${entry.line.quantity}` })
        .where(
          and(
            eq(variant.id, entry.variant.id),
            sql`${variant.stock} >= ${entry.line.quantity}`,
          ),
        )
        .returning({ id: variant.id });
      if (decremented.length === 0) {
        throw new InsufficientStockError(entry.product.name);
      }
    }

    const [orderRow] = await tx
      .insert(order)
      .values({
        id: orderId,
        storeId: storeRow.id,
        token: orderToken,
        state: 'pending',
        currency: storeRow.currency,
        buyerEmail: input.buyerEmail,
        shippingName: input.shipping?.name ?? null,
        shippingLine1: input.shipping?.line1 ?? null,
        shippingLine2: input.shipping?.line2 ?? null,
        shippingCity: input.shipping?.city ?? null,
        shippingPostalCode: input.shipping?.postalCode ?? null,
        shippingCountry: input.shipping?.country ?? null,
        subtotalAmount,
        shippingAmount,
        totalAmount,
        expiresAt: expiryDate(),
      })
      .returning();
    if (!orderRow) throw new Error('Failed to create order');

    await tx.insert(orderLine).values(
      lines.map((entry) => ({
        id: randomUUID(),
        orderId,
        variantId: entry.variant.id,
        productName: entry.product.name,
        variantLabel: variantLabel(entry.variant.combination),
        sku: entry.variant.sku,
        quantity: entry.line.quantity,
        unitPriceAmount: entry.variant.priceAmount,
        fulfillmentMode: entry.variant.fulfillmentMode,
        fulfillmentState:
          entry.variant.fulfillmentMode === 'digital' ? 'pending' : 'unfulfilled',
      })),
    );

    // Cart is consumed by the order; returning() guards against a
    // concurrent checkout of the same cart winning the delete.
    const consumed = await tx
      .delete(cartLine)
      .where(eq(cartLine.cartId, activeCart.id))
      .returning({ id: cartLine.id });
    if (consumed.length === 0) {
      throw new ValidationError({ cart: ['Your cart was already checked out'] });
    }

    const [paymentRow] = await tx
      .insert(payment)
      .values({
        id: randomUUID(),
        orderId,
        provider: getPaymentProvider().name,
        amount: totalAmount,
        currency: storeRow.currency,
        status: 'created',
      })
      .returning();
    if (!paymentRow) throw new Error('Failed to create payment');

    return { orderRow, paymentRow };
  });

  // Provider session creation happens after the transaction; failure
  // compensates by cancelling the order and releasing stock.
  const provider = getPaymentProvider();
  try {
    const checkout = await provider.createCheckoutSession({
      paymentId: created.paymentRow.id,
      orderId,
      orderToken,
      storeId: storeRow.id,
      accountId: storeRow.accountId,
      currency: storeRow.currency.toLowerCase(),
      totalAmount,
      lineItems: [
        ...lines.map((entry) => ({
          name: `${entry.product.name} (${variantLabel(entry.variant.combination)})`,
          amount: entry.variant.priceAmount,
          quantity: entry.line.quantity,
        })),
        ...(shippingAmount > 0
          ? [{ name: 'Shipping', amount: shippingAmount, quantity: 1 }]
          : []),
      ],
      shipping: hasPhysical ? { required: true, amount: shippingAmount } : null,
      buyerEmail: input.buyerEmail,
      successUrl: `${originFor(storeRow.slug)}/stores/${storeRow.slug}/orders/${orderToken}?checkout=success`,
      cancelUrl: `${originFor(storeRow.slug)}/stores/${storeRow.slug}/cart?checkout=cancelled`,
      connectedAccountId: connected.providerAccountId,
    });

    await db
      .update(payment)
      .set({ checkoutSessionId: checkout.providerSessionId, updatedAt: new Date() })
      .where(eq(payment.id, created.paymentRow.id));

    return { order: created.orderRow, checkoutUrl: checkout.url };
  } catch (error) {
    await cancelOrder(orderId);
    throw error;
  }
}

function originFor(storeSlug: string): string {
  void storeSlug;
  return (
    process.env.DEV_PAYMENT_BASE_URL ??
    process.env.BETTER_AUTH_URL ??
    'http://localhost:3001'
  );
}

/**
 * pending → paid. Idempotent: only a pending order transitions, so replayed
 * webhooks cannot duplicate the paid state or its entitlements.
 */
export async function markOrderPaid(orderId: string): Promise<boolean> {
  const changed = await db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(order)
      .where(eq(order.id, orderId))
      .for('update');
    const target = rows[0];
    if (!target || target.state !== 'pending') return false;

    await tx
      .update(order)
      .set({ state: 'paid', paidAt: new Date(), updatedAt: new Date() })
      .where(eq(order.id, orderId));

    // Digital lines become entitled exactly once.
    const lines = await tx
      .select()
      .from(orderLine)
      .where(eq(orderLine.orderId, orderId));

    for (const line of lines) {
      if (line.fulfillmentMode !== 'digital' || !line.variantId) continue;

      await tx
        .update(orderLine)
        .set({ fulfillmentState: 'entitled' })
        .where(eq(orderLine.id, line.id));

      const files = await tx
        .select({ assetId: variantFile.assetId })
        .from(variantFile)
        .where(eq(variantFile.variantId, line.variantId));

      for (const file of files) {
        await tx
          .insert(entitlement)
          .values({ id: randomUUID(), orderLineId: line.id, assetId: file.assetId })
          .onConflictDoNothing();
      }
    }

    await tx
      .update(payment)
      .set({ status: 'succeeded', updatedAt: new Date() })
      .where(and(eq(payment.orderId, orderId), eq(payment.status, 'created')));

    return true;
  });

  if (changed) {
    // Confirmation email (D-012); failure never fails the webhook.
    const [orderRow] = await db
      .select()
      .from(order)
      .where(eq(order.id, orderId))
      .limit(1);
    if (orderRow) {
      const lines = await db
        .select()
        .from(orderLine)
        .where(eq(orderLine.orderId, orderId));
      const [storeRow] = await db
        .select({ name: store.name, slug: store.slug })
        .from(store)
        .where(eq(store.id, orderRow.storeId))
        .limit(1);
      if (storeRow) {
        await sendOrderPaidEmail(orderRow, lines, storeRow);
      }
    }
  }

  return changed;
}

/**
 * pending → cancelled, releasing decremented stock. Idempotent: stock is
 * released only on the single pending → cancelled transition.
 */
export async function cancelOrder(orderId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [target] = await tx
      .select()
      .from(order)
      .where(eq(order.id, orderId))
      .for('update');
    if (!target || target.state !== 'pending') return false;

    const lines = await tx
      .select()
      .from(orderLine)
      .where(eq(orderLine.orderId, orderId));

    for (const line of lines) {
      if (line.fulfillmentMode !== 'physical' || !line.variantId) continue;
      await tx
        .update(variant)
        .set({ stock: sql`${variant.stock} + ${line.quantity}` })
        .where(eq(variant.id, line.variantId));
    }

    await tx
      .update(order)
      .set({ state: 'cancelled', updatedAt: new Date() })
      .where(eq(order.id, orderId));

    await tx
      .update(payment)
      .set({ status: 'failed', updatedAt: new Date() })
      .where(and(eq(payment.orderId, orderId), eq(payment.status, 'created')));

    return true;
  });
}

/** D-021: cancel expired pending orders, releasing their stock. */
export async function expirePendingOrders(storeId?: string): Promise<number> {
  const stale = await db
    .select({ id: order.id })
    .from(order)
    .where(
      and(
        eq(order.state, 'pending'),
        lt(order.expiresAt, new Date()),
        ...(storeId ? [eq(order.storeId, storeId)] : []),
      ),
    );

  let expired = 0;
  for (const row of stale) {
    if (await cancelOrder(row.id)) expired += 1;
  }
  return expired;
}

/** Public order lookup by store + secret token. */
export async function getOrderByToken(storeId: string, token: string) {
  const [orderRow] = await db
    .select()
    .from(order)
    .where(and(eq(order.storeId, storeId), eq(order.token, token)))
    .limit(1);
  if (!orderRow) return null;

  const lines = await db
    .select()
    .from(orderLine)
    .where(eq(orderLine.orderId, orderRow.id));

  return { order: orderRow, lines };
}
