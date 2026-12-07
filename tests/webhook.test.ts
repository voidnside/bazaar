import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { order, variant, webhookEvent } from '@/db/schema';
import { POST } from '@/app/api/webhooks/payments/route';
import {
  buildDevEvent,
  signDevEvent,
} from '@/modules/payments/dev-provider';
import { createOrderFromCart, markOrderPaid } from '@/modules/orders/service';
import { addToCart } from '@/modules/cart/service';
import { createProduct, setPublicationState } from '@/modules/catalog/product-service';
import { createProductType } from '@/modules/catalog/type-service';
import { updateVariant } from '@/modules/catalog/variant-service';
import { requireMembership } from '@/modules/merchant-accounts/service';
import { connectedPaymentAccount } from '@/db/schema';
import { makeAccount, makeStore, makeUser } from './fixtures';

const URL = 'http://localhost/api/webhooks/payments';

function request(body: string, signature: string | null): Request {
  return new Request(URL, {
    method: 'POST',
    body,
    headers: {
      'content-type': 'application/json',
      ...(signature ? { 'x-dev-signature': signature } : {}),
    },
  });
}

async function pendingOrder() {
  const user = await makeUser();
  const account = await makeAccount(user.id);
  const store = await makeStore(account.id, 'webhook-store');
  const ctx = await requireMembership(user.id, account.id);
  const type = await createProductType(ctx, store.id, 'Thing');
  const product = await createProduct(ctx, store.id, {
    productTypeId: type.id,
    name: 'Webhook Widget',
    slug: `wh-widget-${store.slug}`,
    values: {},
  });
  await setPublicationState(ctx, store.id, product.id, 'published');

  const [v] = await db
    .select()
    .from(variant)
    .where(eq(variant.productId, product.id));
  await updateVariant(ctx, store.id, v!.id, {
    priceAmount: 1000,
    stock: 3,
  });

  await db.insert(connectedPaymentAccount).values({
    id: crypto.randomUUID(),
    accountId: account.id,
    provider: 'dev',
    providerAccountId: `acct_${account.id.slice(0, 8)}`,
    status: 'active',
  });

  const { token } = await addToCart(store.id, null, v!.id, 1);
  const { order: created } = await createOrderFromCart(store.slug, token, {
    buyerEmail: 'wh@example.com',
    shipping: {
      name: 'Webhook Buyer',
      line1: '1 Webhook Way',
      city: 'Eventville',
      postalCode: '00000',
      country: 'US',
    },
  });

  return { store, order: created };
}

describe('payment webhook endpoint', () => {
  it('rejects unsigned or tampered deliveries', async () => {
    const { order: target } = await pendingOrder();
    const body = JSON.stringify(buildDevEvent('payment.succeeded', target.id));

    const unsigned = await POST(request(body, null));
    expect(unsigned.status).toBe(400);

    const tampered = await POST(request(body, 'a'.repeat(64)));
    expect(tampered.status).toBe(400);

    // Order untouched by rejected deliveries.
    const [row] = await db.select().from(order).where(eq(order.id, target.id));
    expect(row?.state).toBe('pending');
  });

  it('marks the order paid exactly once; replays are acknowledged no-ops', async () => {
    const { order: target } = await pendingOrder();
    const body = JSON.stringify(
      buildDevEvent('payment.succeeded', target.id, 'evt_replay_test_1'),
    );
    const signature = signDevEvent(body);

    const first = await POST(request(body, signature));
    expect(first.status).toBe(200);
    expect((await first.json()).duplicate).toBeUndefined();

    const [paid] = await db.select().from(order).where(eq(order.id, target.id));
    expect(paid?.state).toBe('paid');
    expect(paid?.paidAt).not.toBeNull();

    // Replay of the identical event: same ID, no second transition.
    const second = await POST(request(body, signature));
    expect(second.status).toBe(200);
    expect((await second.json()).duplicate).toBe(true);

    const events = await db
      .select()
      .from(webhookEvent)
      .where(eq(webhookEvent.eventId, 'evt_replay_test_1'));
    expect(events).toHaveLength(1);

    const [stillPaid] = await db
      .select()
      .from(order)
      .where(eq(order.id, target.id));
    expect(stillPaid?.state).toBe('paid');
  });

  it('cancels a pending order on payment.failed and releases stock', async () => {
    const { store, order: target } = await pendingOrder();
    const [before] = await db
      .select()
      .from(variant)
      .where(eq(variant.storeId, store.id));
    expect(before?.stock).toBe(2); // 3 - 1 decremented at checkout

    const body = JSON.stringify(buildDevEvent('payment.failed', target.id));
    const res = await POST(request(body, signDevEvent(body)));
    expect(res.status).toBe(200);

    const [cancelled] = await db
      .select()
      .from(order)
      .where(eq(order.id, target.id));
    expect(cancelled?.state).toBe('cancelled');

    const [after] = await db
      .select()
      .from(variant)
      .where(eq(variant.storeId, store.id));
    expect(after?.stock).toBe(3); // released exactly once
  });

  it('a failed payment event after paid does not reopen the order', async () => {
    const { order: target } = await pendingOrder();
    await markOrderPaid(target.id);

    const body = JSON.stringify(buildDevEvent('payment.failed', target.id));
    const res = await POST(request(body, signDevEvent(body)));
    expect(res.status).toBe(200);

    const [row] = await db.select().from(order).where(eq(order.id, target.id));
    expect(row?.state).toBe('paid'); // terminal states are not reopened
  });

  it('acknowledges unknown event types without side effects', async () => {
    const { order: target } = await pendingOrder();
    const event = { ...buildDevEvent('payment.succeeded', target.id), type: 'payment.other' };
    const body = JSON.stringify(event);
    const res = await POST(request(body, signDevEvent(body)));
    expect(res.status).toBe(200);

    const [row] = await db.select().from(order).where(eq(order.id, target.id));
    expect(row?.state).toBe('pending');
  });
});
