import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { db } from '@/db/client';
import { webhookEvent } from '@/db/schema';
import { getPaymentProvider } from '@/modules/payments/provider';
import { cancelOrder, markOrderPaid } from '@/modules/orders/service';

function eventKey(provider: string, eventId: string) {
  return and(
    eq(webhookEvent.provider, provider),
    eq(webhookEvent.eventId, eventId),
  );
}

/**
 * Signed, retryable, idempotent payment webhooks (MVP Phase 4 acceptance):
 * - signature verified before any processing;
 * - the unique provider event ID makes replays no-ops;
 * - a failed processing attempt returns 500 so the provider retries, and the
 *   retry reprocesses because the event was not marked processed.
 */
export async function POST(request: Request) {
  const body = await request.text();
  const provider = getPaymentProvider();

  let event;
  try {
    event = provider.verifyAndParseEvent(
      body,
      request.headers.get('x-dev-signature') ??
        request.headers.get('stripe-signature'),
    );
  } catch {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
  }

  // Idempotency: first delivery inserts; replays find the existing row.
  const inserted = await db
    .insert(webhookEvent)
    .values({
      id: randomUUID(),
      provider: provider.name,
      eventId: event.id,
      type: event.type,
      orderId: event.orderId,
      payload: event.raw,
    })
    .onConflictDoNothing()
    .returning({ id: webhookEvent.id });

  let rowId = inserted[0]?.id;

  if (!rowId) {
    const [existing] = await db
      .select({ id: webhookEvent.id, processedAt: webhookEvent.processedAt })
      .from(webhookEvent)
      .where(eventKey(provider.name, event.id))
      .limit(1);

    if (existing?.processedAt) {
      // Replay of an already-processed event: acknowledge without effects.
      return NextResponse.json({ duplicate: true, processed: false });
    }
    // Previous delivery failed before processing: fall through and retry.
    rowId = existing?.id;
  }

  if (!rowId) {
    return NextResponse.json({ error: 'Could not record event' }, { status: 500 });
  }

  try {
    if (event.type === 'payment.succeeded' && event.orderId) {
      await markOrderPaid(event.orderId);
    } else if (event.type === 'payment.failed' && event.orderId) {
      await cancelOrder(event.orderId);
    }

    await db
      .update(webhookEvent)
      .set({ processedAt: new Date() })
      .where(eq(webhookEvent.id, rowId));

    return NextResponse.json({ received: true, type: event.type });
  } catch (error) {
    console.error('Webhook processing failed', error);
    // 500 tells the provider to retry; the event row stays unprocessed.
    return NextResponse.json({ error: 'Processing failed' }, { status: 500 });
  }
}
