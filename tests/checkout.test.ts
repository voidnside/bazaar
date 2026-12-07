import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '@/db/client';
import {
  entitlement,
  mediaAsset,
  order,
  orderLine,
  payment,
  variant,
  variantFile,
} from '@/db/schema';
import {
  PaymentNotConnectedError,
  cancelOrder,
  createOrderFromCart,
  expirePendingOrders,
  markOrderPaid,
} from '@/modules/orders/service';
import { addToCart, getCartView } from '@/modules/cart/service';
import {
  createProduct,
  setPublicationState,
} from '@/modules/catalog/product-service';
import { createProductType } from '@/modules/catalog/type-service';
import { updateVariant } from '@/modules/catalog/variant-service';
import { requireMembership } from '@/modules/merchant-accounts/service';
import { makeAccount, makeStore, makeUser } from './fixtures';

async function setup(options: { physical?: boolean; connected?: boolean } = {}) {
  const physical = options.physical ?? true;
  const user = await makeUser();
  const account = await makeAccount(user.id);
  const store = await makeStore(account.id, 'checkout-store');
  const ctx = await requireMembership(user.id, account.id);
  const type = await createProductType(ctx, store.id, 'Buyable');
  const product = await createProduct(ctx, store.id, {
    productTypeId: type.id,
    name: 'Widget',
    slug: `widget-${store.slug}`,
    values: {},
  });
  await setPublicationState(ctx, store.id, product.id, 'published');

  const [productVariant] = await db
    .select()
    .from(variant)
    .where(eq(variant.productId, product.id));

  await updateVariant(ctx, store.id, productVariant!.id, {
    priceAmount: 2500,
    stock: physical ? 5 : null,
    fulfillmentMode: physical ? 'physical' : 'digital',
  });

  if (options.connected !== false) {
    const { connectedPaymentAccount } = await import('@/db/schema');
    await db.insert(connectedPaymentAccount).values({
      id: crypto.randomUUID(),
      accountId: account.id,
      provider: 'dev',
      providerAccountId: `acct_dev_${account.id.slice(0, 8)}`,
      status: 'active',
    });
  }

  const shipping = physical
    ? {
        name: 'Ada Lovelace',
        line1: '1 Test Street',
        city: 'Testville',
        postalCode: '12345',
        country: 'US',
      }
    : null;

  return { ctx, store, account, product, variant: productVariant!, shipping };
}

async function ordersOf(storeId: string) {
  return db.select().from(order).where(eq(order.storeId, storeId));
}

async function linesOf(orderId: string) {
  return db.select().from(orderLine).where(eq(orderLine.orderId, orderId));
}

describe('order creation (checkout-flow §2)', () => {
  it('creates a pending order with immutable snapshots and decrements stock', async () => {
    const { ctx, store, variant: v, shipping } = await setup();

    const { token } = await addToCart(store.id, null, v.id, 2);
    const result = await createOrderFromCart(store.slug, token, {
      buyerEmail: 'buyer@example.com',
      shipping,
    });

    expect(result.order.state).toBe('pending');
    // The order records the store that originated the purchase (acceptance).
    expect(result.order.storeId).toBe(store.id);
    expect(result.order.totalAmount).toBe(5000);
    expect(result.checkoutUrl).toContain('/dev-pay/');

    // Stock decremented by the ordered quantity.
    const [after] = await db.select().from(variant).where(eq(variant.id, v.id));
    expect(after?.stock).toBe(3);

    // Snapshot rows hold purchase-time values.
    const lines = await linesOf(result.order.id);
    expect(lines).toHaveLength(1);
    expect(lines[0]?.productName).toBe('Widget');
    expect(lines[0]?.unitPriceAmount).toBe(2500);

    // Cart was consumed.
    expect((await getCartView(store.id, token))?.lines).toHaveLength(0);

    // Changing the live price does not touch the snapshot.
    await updateVariant(ctx, store.id, v.id, { priceAmount: 9999 });
    const [unchanged] = await linesOf(result.order.id);
    expect(unchanged?.unitPriceAmount).toBe(2500);
  });

  it('rejects checkout when stock ran out after adding to cart', async () => {
    const { ctx, store, variant: v, shipping } = await setup();
    await updateVariant(ctx, store.id, v.id, { stock: 1 });

    const { token } = await addToCart(store.id, null, v.id, 1);
    // Stock drops to zero between cart and checkout.
    await updateVariant(ctx, store.id, v.id, { stock: 0 });

    await expect(
      createOrderFromCart(store.slug, token, {
        buyerEmail: 'buyer@example.com',
        shipping,
      }),
    ).rejects.toMatchObject({
      name: 'ValidationError',
      fieldErrors: { cart: [expect.stringMatching(/out of stock/i)] },
    });

    expect(await ordersOf(store.id)).toHaveLength(0);
    const [after] = await db.select().from(variant).where(eq(variant.id, v.id));
    expect(after?.stock).toBe(0);
  });

  it('requires a shipping address only for physical orders', async () => {
    const digital = await setup({ physical: false });
    const { token } = await addToCart(
      digital.store.id,
      null,
      digital.variant.id,
      1,
    );

    const digitalOrder = await createOrderFromCart(digital.store.slug, token, {
      buyerEmail: 'buyer@example.com',
      shipping: null,
    });
    expect(digitalOrder.order.state).toBe('pending');
    expect(digitalOrder.order.shippingAmount).toBe(0);

    const physical = await setup();
    const { token: pToken } = await addToCart(
      physical.store.id,
      null,
      physical.variant.id,
      1,
    );
    await expect(
      createOrderFromCart(physical.store.slug, pToken, {
        buyerEmail: 'buyer@example.com',
        shipping: null,
      }),
    ).rejects.toMatchObject({
      name: 'ValidationError',
      fieldErrors: { shipping: [expect.stringMatching(/shipping/i)] },
    });
  });

  it('blocks checkout until a payment account is connected', async () => {
    const { store, variant: v, shipping } = await setup({ connected: false });
    const { token } = await addToCart(store.id, null, v.id, 1);

    await expect(
      createOrderFromCart(store.slug, token, {
        buyerEmail: 'buyer@example.com',
        shipping,
      }),
    ).rejects.toBeInstanceOf(PaymentNotConnectedError);
  });

  it('the redirect target never marks an order paid', async () => {
    const { store, variant: v, shipping } = await setup();
    const { token } = await addToCart(store.id, null, v.id, 1);
    const { order: created } = await createOrderFromCart(store.slug, token, {
      buyerEmail: 'buyer@example.com',
      shipping,
    });

    // Creating the order (which ends in a redirect) leaves it pending.
    expect(created.state).toBe('pending');
    const [reloaded] = await ordersOf(store.id);
    expect(reloaded?.state).toBe('pending');
    expect(reloaded?.paidAt).toBeNull();
  });
});

describe('order state transitions', () => {
  it('marks paid once and grants entitlements exactly once', async () => {
    const { store, variant: v } = await setup({ physical: false });

    // Give the variant a private digital file.
    const { getStorage } = await import('@/modules/media/storage');
    const stored = await getStorage().put(store.id, 'private', {
      name: 'album.zip',
      type: 'application/zip',
      size: 4,
      arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer,
    });
    const [asset] = await db
      .insert(mediaAsset)
      .values({
        id: crypto.randomUUID(),
        storeId: store.id,
        kind: 'digital_file',
        storageKey: stored.key,
        mimeType: stored.mimeType,
        byteSize: stored.byteSize,
        originalName: 'album.zip',
      })
      .returning();
    await db.insert(variantFile).values({ variantId: v.id, assetId: asset!.id });

    const { token } = await addToCart(store.id, null, v.id, 1);
    const { order: created } = await createOrderFromCart(store.slug, token, {
      buyerEmail: 'buyer@example.com',
      shipping: null,
    });

    expect(await markOrderPaid(created.id)).toBe(true);
    // Replay: the second paid transition is a no-op.
    expect(await markOrderPaid(created.id)).toBe(false);

    const [paid] = await ordersOf(store.id);
    expect(paid?.state).toBe('paid');
    expect(paid?.paidAt).not.toBeNull();

    const lines = await linesOf(created.id);
    expect(lines[0]?.fulfillmentState).toBe('entitled');

    const entitlements = await db
      .select()
      .from(entitlement)
      .where(eq(entitlement.orderLineId, lines[0]!.id));
    expect(entitlements).toHaveLength(1);

    // Third replay still grants nothing new.
    expect(await markOrderPaid(created.id)).toBe(false);
    const stillOne = await db
      .select()
      .from(entitlement)
      .where(eq(entitlement.orderLineId, lines[0]!.id));
    expect(stillOne).toHaveLength(1);
  });

  it('cancels once and releases stock exactly once', async () => {
    const { store, variant: v, shipping } = await setup();
    const { token } = await addToCart(store.id, null, v.id, 2);
    const { order: created } = await createOrderFromCart(store.slug, token, {
      buyerEmail: 'buyer@example.com',
      shipping,
    });

    // Stock was 5 - 2 = 3 after checkout.
    let [current] = await db.select().from(variant).where(eq(variant.id, v.id));
    expect(current?.stock).toBe(3);

    expect(await cancelOrder(created.id)).toBe(true);
    expect(await cancelOrder(created.id)).toBe(false); // idempotent

    [current] = await db.select().from(variant).where(eq(variant.id, v.id));
    expect(current?.stock).toBe(5); // released exactly once

    const [cancelled] = await ordersOf(store.id);
    expect(cancelled?.state).toBe('cancelled');
  });

  it('expires stale pending orders and releases their stock', async () => {
    const { store, variant: v, shipping } = await setup();
    const { token } = await addToCart(store.id, null, v.id, 1);
    const { order: created } = await createOrderFromCart(store.slug, token, {
      buyerEmail: 'buyer@example.com',
      shipping,
    });

    await db
      .update(order)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(order.id, created.id));

    const expired = await expirePendingOrders(store.id);
    expect(expired).toBe(1);

    const [state] = await ordersOf(store.id);
    expect(state?.state).toBe('cancelled');
    const [current] = await db
      .select()
      .from(variant)
      .where(eq(variant.id, v.id));
    expect(current?.stock).toBe(5);

    // Running the sweep again changes nothing.
    expect(await expirePendingOrders(store.id)).toBe(0);
  });
});

describe('payment records', () => {
  it('creates a payment row tied to the order', async () => {
    const { store, variant: v, shipping } = await setup();
    const { token } = await addToCart(store.id, null, v.id, 1);
    const { order: created } = await createOrderFromCart(store.slug, token, {
      buyerEmail: 'buyer@example.com',
      shipping,
    });

    const [paymentRow] = await db
      .select()
      .from(payment)
      .where(eq(payment.orderId, created.id));
    expect(paymentRow).toBeDefined();
    expect(paymentRow?.status).toBe('created');
    expect(paymentRow?.checkoutSessionId).toMatch(/^dev_cs_/);
    expect(paymentRow?.amount).toBe(created.totalAmount);
  });
});
