'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { order, payment, store, webhookEvent } from '@/db/schema';
import { buildDevEvent, signDevEvent } from './dev-provider';

/**
 * Dev simulator actions: they only EMIT signed webhooks to our own endpoint.
 * No code path here mutates order state — the webhook handler does, which is
 * what makes "a client redirect cannot mark an order paid" true by design.
 */

async function origin(): Promise<string> {
  const headerStore = await headers();
  return headerStore.get('origin') ?? 'http://localhost:3001';
}

async function requirePayment(sessionId: string) {
  const [found] = await db
    .select({ payment, order, storeSlug: store.slug })
    .from(payment)
    .innerJoin(order, eq(payment.orderId, order.id))
    .innerJoin(store, eq(order.storeId, store.id))
    .where(eq(payment.checkoutSessionId, sessionId))
    .limit(1);
  return found ?? null;
}

async function deliverEvent(body: string, signature: string): Promise<void> {
  const response = await fetch(`${await origin()}/api/webhooks/payments`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-dev-signature': signature,
    },
    body,
  });
  if (!response.ok) {
    throw new Error(`Webhook delivery failed: ${response.status}`);
  }
}

export async function simulatePaymentAction(formData: FormData): Promise<void> {
  const sessionId = String(formData.get('sessionId') ?? '');
  const outcome = String(formData.get('outcome') ?? 'succeeded');

  const found = await requirePayment(sessionId);
  if (!found) redirect('/');

  const type = outcome === 'failed' ? 'payment.failed' : 'payment.succeeded';
  const event = buildDevEvent(type, found.order.id);
  const body = JSON.stringify(event);

  await deliverEvent(body, signDevEvent(body));

  redirect(
    `/stores/${found.storeSlug}/orders/${found.order.token}?checkout=${outcome}`,
  );
}

export async function replayLastWebhookAction(formData: FormData): Promise<void> {
  const sessionId = String(formData.get('sessionId') ?? '');
  const found = await requirePayment(sessionId);
  if (!found) redirect('/');

  const [previous] = await db
    .select()
    .from(webhookEvent)
    .where(eq(webhookEvent.orderId, found.order.id))
    .orderBy(webhookEvent.receivedAt)
    .limit(1);
  if (!previous) {
    redirect(`/stores/${found.storeSlug}/orders/${found.order.token}`);
  }

  // Re-deliver the identical event body and ID: the endpoint must no-op.
  const body = JSON.stringify(previous.payload);
  await deliverEvent(body, signDevEvent(body));

  redirect(
    `/stores/${found.storeSlug}/orders/${found.order.token}?replayed=1`,
  );
}
