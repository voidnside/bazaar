import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import {
  FulfillLineForm,
  RefundOrderButton,
} from '@/components/dashboard/order-forms';
import { requireUser } from '@/modules/identity/session';
import { resolveActiveAccount } from '@/modules/merchant-accounts/active-account';
import { resolveActiveStore } from '@/modules/stores/active-store';
import { NotFoundError } from '@/modules/catalog/errors';
import { getOrderDetail } from '@/modules/fulfillment/service';
import { formatPrice } from '@/modules/storefront/render';

const STATE_BADGES: Record<string, string> = {
  pending: 'bg-amber-100 text-amber-700',
  paid: 'bg-green-100 text-green-700',
  cancelled: 'bg-gray-100 text-gray-600',
  refunded: 'bg-red-100 text-red-700',
};

export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const { orderId } = await params;

  const session = await requireUser();
  const ctx = await resolveActiveAccount(session.user.id);
  if (!ctx) redirect('/dashboard?setup=account');

  const storeRow = await resolveActiveStore(ctx);
  if (!storeRow) redirect('/dashboard?setup=store');

  let detail;
  try {
    detail = await getOrderDetail(ctx, storeRow.id, orderId);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }

  const { order: orderRow, lines, payment } = detail;

  return (
    <section className="flex max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-gray-500">
            <Link href="/dashboard/orders" className="text-blue-600 hover:underline">
              Orders
            </Link>
          </p>
          <h1 className="flex items-center gap-3 text-xl font-semibold">
            Order {orderRow.token.slice(0, 8)}…
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs ${STATE_BADGES[orderRow.state] ?? ''}`}
            >
              {orderRow.state}
            </span>
          </h1>
          <p className="text-sm text-gray-600">
            {orderRow.buyerEmail ?? 'Guest buyer'} ·{' '}
            {new Date(orderRow.createdAt).toLocaleString()}
          </p>
        </div>
        {orderRow.state === 'paid' && <RefundOrderButton orderId={orderRow.id} />}
      </div>

      <div className="rounded-md border border-gray-200 bg-white p-4">
        <p className="mb-3 text-sm font-semibold text-gray-700">Lines</p>
        <ul className="flex flex-col gap-4">
          {lines.map((line) => (
            <li key={line.id} className="border-t border-gray-100 pt-3 first:border-0 first:pt-0">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="font-medium">{line.productName}</p>
                  <p className="text-sm text-gray-500">
                    {line.variantLabel} · {line.sku} × {line.quantity} ·{' '}
                    {formatPrice(line.unitPriceAmount * line.quantity, orderRow.currency)}
                  </p>
                  <p className="mt-1 text-xs text-gray-400">
                    {line.fulfillmentMode === 'digital'
                      ? `Digital: ${line.fulfillmentState}`
                      : `Physical: ${line.fulfillmentState}`}
                    {line.trackingNumber && ` · tracking ${line.trackingNumber}`}
                  </p>
                </div>

                {line.fulfillmentMode === 'physical' &&
                  orderRow.state === 'paid' &&
                  line.fulfillmentState === 'unfulfilled' && (
                    <FulfillLineForm orderId={orderRow.id} lineId={line.id} />
                  )}
                {line.fulfillmentMode === 'physical' &&
                  line.fulfillmentState === 'fulfilled' && (
                    <span className="rounded bg-green-100 px-2 py-0.5 text-xs text-green-700">
                      Fulfilled
                    </span>
                  )}
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="rounded-md border border-gray-200 bg-white p-4 text-sm">
        <p className="mb-2 font-semibold text-gray-700">Summary</p>
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span>{formatPrice(orderRow.subtotalAmount, orderRow.currency)}</span>
        </div>
        <div className="flex justify-between">
          <span>Shipping</span>
          <span>{formatPrice(orderRow.shippingAmount, orderRow.currency)}</span>
        </div>
        <div className="mt-1 flex justify-between border-t border-gray-100 pt-2 font-semibold">
          <span>Total</span>
          <span>{formatPrice(orderRow.totalAmount, orderRow.currency)}</span>
        </div>
        {payment && (
          <p className="mt-3 text-xs text-gray-400">
            Payment {payment.provider} · session {payment.checkoutSessionId ?? '—'} ·{' '}
            {payment.status}
          </p>
        )}
      </div>

      {orderRow.shippingLine1 && (
        <div className="rounded-md border border-gray-200 bg-white p-4 text-sm text-gray-600">
          <p className="mb-1 font-semibold text-gray-700">Shipping address</p>
          <p>{orderRow.shippingName}</p>
          <p>{orderRow.shippingLine1}</p>
          {orderRow.shippingLine2 && <p>{orderRow.shippingLine2}</p>}
          <p>
            {orderRow.shippingCity} {orderRow.shippingPostalCode},{' '}
            {orderRow.shippingCountry}
          </p>
        </div>
      )}
    </section>
  );
}
