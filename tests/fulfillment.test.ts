import { describe, expect, it } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { db } from '@/db/client';
import {
  connectedPaymentAccount,
  entitlement,
  mediaAsset,
  order,
  orderLine,
  sentEmail,
  variant,
  variantFile,
} from '@/db/schema';
import { GET as getFile } from '@/app/api/files/[assetId]/route';
import {
  InvalidTransitionError,
  markLineFulfilled,
  refundOrder,
} from '@/modules/fulfillment/service';
import {
  createOrderFromCart,
  markOrderPaid,
} from '@/modules/orders/service';
import { addToCart } from '@/modules/cart/service';
import {
  createProduct,
  setPublicationState,
} from '@/modules/catalog/product-service';
import { createProductType } from '@/modules/catalog/type-service';
import { updateVariant } from '@/modules/catalog/variant-service';
import { getStorage } from '@/modules/media/storage';
import { requireMembership } from '@/modules/merchant-accounts/service';
import { makeAccount, makeStore, makeUser } from './fixtures';

async function setup() {
  const user = await makeUser();
  const account = await makeAccount(user.id);
  const store = await makeStore(account.id, 'fulfill-store');
  const ctx = await requireMembership(user.id, account.id);

  await db.insert(connectedPaymentAccount).values({
    id: crypto.randomUUID(),
    accountId: account.id,
    provider: 'dev',
    providerAccountId: `acct_${account.id.slice(0, 8)}`,
    status: 'active',
  });

  return { ctx, store };
}

async function makeSellable(
  ctx: Awaited<ReturnType<typeof requireMembership>>,
  storeId: string,
  typeId: string,
  opts: { name: string; slug: string; mode: 'physical' | 'digital'; stock: number },
) {
  const product = await createProduct(ctx, storeId, {
    productTypeId: typeId,
    name: opts.name,
    slug: opts.slug,
    values: {},
  });
  await setPublicationState(ctx, storeId, product.id, 'published');

  const [v] = await db
    .select()
    .from(variant)
    .where(eq(variant.productId, product.id));

  await updateVariant(ctx, storeId, v!.id, {
    priceAmount: 1000,
    fulfillmentMode: opts.mode,
    stock: opts.mode === 'physical' ? opts.stock : null,
  });

  return { product, variant: v! };
}

async function attachFile(ctx: Awaited<ReturnType<typeof requireMembership>>, storeId: string, variantId: string) {
  const stored = await getStorage().put(storeId, 'private', {
    name: 'release.zip',
    type: 'application/zip',
    size: 4,
    arrayBuffer: async () => new Uint8Array([9, 9, 9, 9]).buffer,
  });
  const [asset] = await db
    .insert(mediaAsset)
    .values({
      id: crypto.randomUUID(),
      storeId,
      kind: 'digital_file',
      storageKey: stored.key,
      mimeType: stored.mimeType,
      byteSize: stored.byteSize,
      originalName: 'release.zip',
    })
    .returning();
  await db.insert(variantFile).values({ variantId, assetId: asset!.id });
  return asset!;
}

function shipping() {
  return {
    name: 'Mixed Buyer',
    line1: '7 Blend Avenue',
    city: 'Mixtown',
    postalCode: '99999',
    country: 'US',
  };
}

async function makeMixedOrder() {
  const { ctx, store } = await setup();
  const type = await createProductType(ctx, store.id, 'Goods');

  const physical = await makeSellable(ctx, store.id, type.id, {
    name: 'Shirt',
    slug: 'shirt',
    mode: 'physical',
    stock: 5,
  });
  const digital = await makeSellable(ctx, store.id, type.id, {
    name: 'Album',
    slug: 'album',
    mode: 'digital',
    stock: 0,
  });
  const asset = await attachFile(ctx, store.id, digital.variant.id);

  const { token } = await addToCart(store.id, null, physical.variant.id, 1);
  await addToCart(store.id, token, digital.variant.id, 1);

  const { order: created } = await createOrderFromCart(store.slug, token, {
    buyerEmail: 'mixed@example.com',
    shipping: shipping(),
  });

  return { ctx, store, physical, digital, asset, order: created };
}

describe('mixed order fulfillment (Phase 5 acceptance)', () => {
  it('digital lines are available while physical lines await fulfillment', async () => {
    const { ctx, store, physical, order: created } = await makeMixedOrder();

    expect(await markOrderPaid(created.id)).toBe(true);

    const lines = await db
      .select()
      .from(orderLine)
      .where(eq(orderLine.orderId, created.id));
    const digitalLine = lines.find((l) => l.fulfillmentMode === 'digital');
    const physicalLine = lines.find((l) => l.fulfillmentMode === 'physical');

    expect(digitalLine?.fulfillmentState).toBe('entitled');
    expect(physicalLine?.fulfillmentState).toBe('unfulfilled');

    // Physical fulfillment does not touch the digital line.
    await markLineFulfilled(
      ctx,
      store.id,
      created.id,
      physicalLine!.id,
      'TRACK-123',
    );

    const after = await db
      .select()
      .from(orderLine)
      .where(eq(orderLine.orderId, created.id));
    expect(
      after.find((l) => l.fulfillmentMode === 'physical')?.fulfillmentState,
    ).toBe('fulfilled');
    expect(
      after.find((l) => l.fulfillmentMode === 'digital')?.fulfillmentState,
    ).toBe('entitled');
    expect(
      after.find((l) => l.fulfillmentMode === 'physical')?.trackingNumber,
    ).toBe('TRACK-123');
    void physical;
  });

  it('sends a shipping email once all physical lines are fulfilled', async () => {
    const { ctx, store, order: created } = await makeMixedOrder();
    await markOrderPaid(created.id);

    const physicalLine = (
      await db
        .select()
        .from(orderLine)
        .where(eq(orderLine.orderId, created.id))
    ).find((l) => l.fulfillmentMode === 'physical')!;

    await markLineFulfilled(ctx, store.id, created.id, physicalLine.id, null);

    const emails = await db
      .select()
      .from(sentEmail)
      .where(eq(sentEmail.recipient, 'mixed@example.com'));
    const subjects = emails.map((mail) => mail.subject);
    expect(subjects.some((s) => s.includes('Order confirmed'))).toBe(true);
    expect(subjects.some((s) => s.includes('shipped'))).toBe(true);
  });

  it('rejects fulfillment transitions that are not allowed', async () => {
    const { ctx, store, order: created } = await makeMixedOrder();
    const lines = await db
      .select()
      .from(orderLine)
      .where(eq(orderLine.orderId, created.id));
    const physicalLine = lines.find((l) => l.fulfillmentMode === 'physical')!;
    const digitalLine = lines.find((l) => l.fulfillmentMode === 'digital')!;

    // Not paid yet.
    await expect(
      markLineFulfilled(ctx, store.id, created.id, physicalLine.id, null),
    ).rejects.toBeInstanceOf(InvalidTransitionError);

    await markOrderPaid(created.id);

    // Digital lines are not manually fulfillable.
    await expect(
      markLineFulfilled(ctx, store.id, created.id, digitalLine.id, null),
    ).rejects.toBeInstanceOf(InvalidTransitionError);

    // Once fulfilled, cannot fulfill twice.
    await markLineFulfilled(ctx, store.id, created.id, physicalLine.id, null);
    await expect(
      markLineFulfilled(ctx, store.id, created.id, physicalLine.id, 'X'),
    ).rejects.toBeInstanceOf(InvalidTransitionError);
  });
});

describe('concurrent checkout (Phase 5 acceptance)', () => {
  it('cannot oversell the last unit', async () => {
    const { ctx, store } = await setup();
    const type = await createProductType(ctx, store.id, 'Scarce');
    const scarce = await makeSellable(ctx, store.id, type.id, {
      name: 'Rare item',
      slug: 'rare-item',
      mode: 'physical',
      stock: 1,
    });

    // Two shoppers, two carts, both buying the last unit at once.
    const cartA = await addToCart(store.id, null, scarce.variant.id, 1);
    const cartB = await addToCart(store.id, null, scarce.variant.id, 1);

    const attempts = await Promise.allSettled([
      createOrderFromCart(store.slug, cartA.token, {
        buyerEmail: 'a@example.com',
        shipping: shipping(),
      }),
      createOrderFromCart(store.slug, cartB.token, {
        buyerEmail: 'b@example.com',
        shipping: shipping(),
      }),
    ]);

    const succeeded = attempts.filter((r) => r.status === 'fulfilled');
    const failed = attempts.filter((r) => r.status === 'rejected');
    expect(succeeded).toHaveLength(1);
    expect(failed).toHaveLength(1);

    const [stockRow] = await db
      .select()
      .from(variant)
      .where(eq(variant.id, scarce.variant.id));
    expect(stockRow?.stock).toBe(0);

    const orders = await db
      .select()
      .from(order)
      .where(eq(order.storeId, store.id));
    expect(orders).toHaveLength(1);
  });
});

describe('refunds (ADR 0014)', () => {
  it('restocks, revokes entitlements, and emails exactly once', async () => {
    const { ctx, store, physical, order: created } = await makeMixedOrder();
    await markOrderPaid(created.id);

    // Checkout decremented 5 → 4.
    let [stockRow] = await db
      .select()
      .from(variant)
      .where(eq(variant.id, physical.variant.id));
    expect(stockRow?.stock).toBe(4);

    const orderLines = await db
      .select()
      .from(orderLine)
      .where(eq(orderLine.orderId, created.id));
    const [entitlementRow] = await db
      .select()
      .from(entitlement)
      .where(
        inArray(
          entitlement.orderLineId,
          orderLines.map((line) => line.id),
        ),
      );
    expect(entitlementRow).toBeDefined();
    expect(entitlementRow?.revokedAt).toBeNull();

    expect(await refundOrder(ctx, store.id, created.id)).toBe(true);
    // Second refund is a no-op (state transition guard).
    expect(await refundOrder(ctx, store.id, created.id)).toBe(false);

    const [refunded] = await db
      .select()
      .from(order)
      .where(eq(order.id, created.id));
    expect(refunded?.state).toBe('refunded');

    // Physical stock restocked automatically.
    [stockRow] = await db
      .select()
      .from(variant)
      .where(eq(variant.id, physical.variant.id));
    expect(stockRow?.stock).toBe(5);

    // Entitlement revoked.
    const [revoked] = await db
      .select()
      .from(entitlement)
      .where(eq(entitlement.id, entitlementRow!.id));
    expect(revoked?.revokedAt).not.toBeNull();

    // Refund email recorded by the dev transport.
    const emails = await db
      .select()
      .from(sentEmail)
      .where(eq(sentEmail.recipient, 'mixed@example.com'));
    expect(emails.some((mail) => mail.subject.includes('refunded'))).toBe(true);
  });
});

describe('buyer download access (Phase 5 acceptance)', () => {
  function fileRequest(assetId: string, orderToken?: string): Request {
    const url = `http://localhost/api/files/${assetId}${
      orderToken ? `?order=${orderToken}` : ''
    }`;
    return new Request(url);
  }

  function fileParams(assetId: string) {
    return { params: Promise.resolve({ assetId }) };
  }

  it('denies anonymous requests without an order token', async () => {
    const { asset } = await makeMixedOrder();
    const res = await getFile(fileRequest(asset.id), fileParams(asset.id));
    expect(res.status).toBe(401);
  });

  it('grants a paid order with a live entitlement', async () => {
    const { asset, order: created } = await makeMixedOrder();
    await markOrderPaid(created.id);

    const res = await getFile(
      fileRequest(asset.id, created.token),
      fileParams(asset.id),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/zip');
  });

  it('denies pending orders, wrong tokens, and revoked entitlements', async () => {
    const { ctx, store, asset, order: created } = await makeMixedOrder();

    // Pending (unpaid) order.
    let res = await getFile(
      fileRequest(asset.id, created.token),
      fileParams(asset.id),
    );
    expect(res.status).toBe(403);

    // Another order's token.
    const other = await makeMixedOrder();
    res = await getFile(
      fileRequest(asset.id, other.order.token),
      fileParams(asset.id),
    );
    expect(res.status).toBe(403);

    // Paid, then refunded → entitlement revoked.
    await markOrderPaid(created.id);
    expect(await refundOrder(ctx, store.id, created.id)).toBe(true);

    res = await getFile(
      fileRequest(asset.id, created.token),
      fileParams(asset.id),
    );
    expect(res.status).toBe(403);

    // Sanity: the still-valid order keeps access.
    await markOrderPaid(other.order.id);
    res = await getFile(
      fileRequest(other.asset.id, other.order.token),
      fileParams(other.asset.id),
    );
    expect(res.status).toBe(200);
  });
});
