import { notFound } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { order, orderLine, payment } from '@/db/schema';
import { formatPrice } from '@/modules/storefront/render';
import {
  replayLastWebhookAction,
  simulatePaymentAction,
} from '@/modules/payments/dev-actions';
import { getPaymentProvider } from '@/modules/payments/provider';

// Session lookup is request-time data.
export const instant = false;

/**
 * Dev-only checkout simulator. It stands in for Stripe-hosted Checkout and
 * only emits signed webhooks; order state changes exclusively in the
 * webhook handler.
 */
export default async function DevPayPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;

  if (getPaymentProvider().name !== 'dev') notFound();

  const [found] = await db
    .select({ payment, order })
    .from(payment)
    .innerJoin(order, eq(payment.orderId, order.id))
    .where(eq(payment.checkoutSessionId, sessionId))
    .limit(1);
  if (!found) notFound();

  const lines = await db
    .select()
    .from(orderLine)
    .where(eq(orderLine.orderId, found.order.id));

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-6 py-10">
      <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">
          Dev payment simulator
        </p>
        <h1 className="mt-1 text-xl font-semibold">Checkout</h1>
        <p className="mt-1 text-sm text-gray-500">
          Stands in for Stripe-hosted Checkout. Nothing on this page writes to
          the order — only the signed webhook does.
        </p>

        <ul className="mt-4 flex flex-col gap-2 border-t border-gray-100 pt-4 text-sm">
          {lines.map((line) => (
            <li key={line.id} className="flex justify-between">
              <span>
                {line.productName} × {line.quantity}
              </span>
              <span>
                {formatPrice(
                  line.unitPriceAmount * line.quantity,
                  found.order.currency,
                )}
              </span>
            </li>
          ))}
          <li className="flex justify-between border-t border-gray-100 pt-2 font-semibold">
            <span>Total</span>
            <span>
              {formatPrice(found.order.totalAmount, found.order.currency)}
            </span>
          </li>
        </ul>

        <div className="mt-5 flex flex-col gap-2">
          <form action={simulatePaymentAction}>
            <input type="hidden" name="sessionId" value={sessionId} />
            <input type="hidden" name="outcome" value="succeeded" />
            <button
              type="submit"
              className="w-full rounded-md bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-500"
            >
              Simulate successful payment
            </button>
          </form>

          <form action={simulatePaymentAction}>
            <input type="hidden" name="sessionId" value={sessionId} />
            <input type="hidden" name="outcome" value="failed" />
            <button
              type="submit"
              className="w-full rounded-md border border-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-50"
            >
              Simulate failed payment
            </button>
          </form>

          <form action={replayLastWebhookAction}>
            <input type="hidden" name="sessionId" value={sessionId} />
            <button
              type="submit"
              className="w-full rounded-md border border-dashed border-gray-300 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50"
            >
              Replay last webhook (idempotency check)
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
