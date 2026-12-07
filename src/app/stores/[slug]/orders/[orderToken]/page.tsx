import Link from 'next/link';
import { notFound } from 'next/navigation';
import { StoreHeader } from '@/components/storefront/chrome';
import { formatPrice } from '@/modules/storefront/render';
import { getStoreBySlug } from '@/modules/storefront/service';
import {
  expirePendingOrders,
  getOrderByToken,
} from '@/modules/orders/service';
import { db } from '@/db/client';
import { eq, inArray } from 'drizzle-orm';
import { mediaAsset, variantFile } from '@/db/schema';

const STATE_STYLES: Record<string, string> = {
  pending: 'bg-amber-100 text-amber-800',
  paid: 'bg-green-100 text-green-800',
  cancelled: 'bg-gray-200 text-gray-600',
  refunded: 'bg-red-100 text-red-700',
};

const STATE_TEXT: Record<string, string> = {
  pending: 'Awaiting payment confirmation',
  paid: 'Paid',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
};

export default async function OrderStatusPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; orderToken: string }>;
  searchParams: Promise<{ checkout?: string; replayed?: string }>;
}) {
  const { slug, orderToken } = await params;
  const { replayed } = await searchParams;

  const storeRow = await getStoreBySlug(slug);
  if (!storeRow) notFound();

  // Lazy expiry sweep (D-021): stale pending orders release their stock.
  await expirePendingOrders(storeRow.id);

  const found = await getOrderByToken(storeRow.id, orderToken);
  if (!found) notFound();

  const { order: orderRow, lines } = found;
  const isPaid = orderRow.state === 'paid';

  // Digital assets for this order's lines (download links when paid).
  const digitalLines = lines.filter(
    (line) => line.fulfillmentMode === 'digital' && line.variantId,
  );
  const assetByLine = new Map<string, string>();
  if (digitalLines.length > 0) {
    const variantIds = digitalLines
      .map((line) => line.variantId!)
      .filter((id): id is string => Boolean(id));
    const files = await db
      .select({ variantId: variantFile.variantId, assetId: mediaAsset.id })
      .from(variantFile)
      .innerJoin(mediaAsset, eq(variantFile.assetId, mediaAsset.id))
      .where(inArray(variantFile.variantId, variantIds));
    for (const file of files) {
      assetByLine.set(file.variantId, file.assetId);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <StoreHeader storeRow={storeRow} cartCount={0} />

      <main className="mx-auto max-w-2xl px-6 py-6">
        <p className="mb-1 text-sm text-gray-500">
          Order <span className="font-mono">{orderToken.slice(0, 8)}…</span>
        </p>
        <div className="mb-4 flex items-center gap-3">
          <h1 className="text-xl font-semibold">Order status</h1>
          <span
            className={`rounded-full px-3 py-1 text-xs font-medium ${STATE_STYLES[orderRow.state] ?? ''}`}
          >
            {STATE_TEXT[orderRow.state] ?? orderRow.state}
          </span>
        </div>

        {replayed && (
          <div className="mb-4 rounded-md border border-blue-200 bg-blue-50 p-4 text-sm text-blue-800">
            Webhook replayed. The duplicate event ID was acknowledged with{' '}
            <strong>no state change</strong> — this order is still{' '}
            {orderRow.state}.
          </div>
        )}

        {orderRow.state === 'pending' && (
          <div className="mb-6 rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            Waiting for the payment provider to confirm via signed webhook.
            This page never marks the order paid itself — refresh after
            payment completes.
          </div>
        )}

        {orderRow.state === 'cancelled' && (
          <div className="mb-6 rounded-md border border-gray-200 bg-white p-4 text-sm text-gray-600">
            This order was cancelled and any reserved stock was released.{' '}
            <Link
              href={`/stores/${storeRow.slug}/cart`}
              className="text-blue-600 hover:underline"
            >
              Return to cart
            </Link>
            .
          </div>
        )}

        <div className="rounded-md border border-gray-200 bg-white p-4">
          <p className="mb-3 text-sm font-semibold text-gray-700">
            Items
          </p>
          <ul className="flex flex-col gap-3 text-sm">
            {lines.map((line) => (
              <li key={line.id} className="flex justify-between gap-4">
                <div>
                  <p className="font-medium">{line.productName}</p>
                  <p className="text-gray-500">
                    {line.variantLabel} · {line.sku} × {line.quantity}
                  </p>
                  <p className="text-xs text-gray-500">
                    {line.fulfillmentMode === 'digital'
                      ? isPaid
                        ? 'Digital delivery unlocked'
                        : 'Digital delivery unlocks after payment'
                      : line.fulfillmentState === 'fulfilled'
                        ? `Shipped${line.trackingNumber ? ` · tracking ${line.trackingNumber}` : ''}`
                        : 'Ships after payment'}
                  </p>
                  {line.fulfillmentMode === 'digital' &&
                    isPaid &&
                    line.variantId &&
                    assetByLine.get(line.variantId) && (
                      <a
                        href={`/api/files/${assetByLine.get(line.variantId)}?order=${orderRow.token}`}
                        className="mt-1 inline-block text-sm text-blue-600 hover:underline"
                      >
                        Download
                      </a>
                    )}
                </div>
                <span className="whitespace-nowrap">
                  {formatPrice(
                    line.unitPriceAmount * line.quantity,
                    orderRow.currency,
                  )}
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-4 flex justify-between border-t border-gray-100 pt-3 text-sm">
            <span>Subtotal</span>
            <span>
              {formatPrice(orderRow.subtotalAmount, orderRow.currency)}
            </span>
          </div>
          {orderRow.shippingAmount > 0 && (
            <div className="flex justify-between text-sm">
              <span>Shipping</span>
              <span>
                {formatPrice(orderRow.shippingAmount, orderRow.currency)}
              </span>
            </div>
          )}
          <div className="mt-1 flex justify-between border-t border-gray-100 pt-2 font-semibold">
            <span>Total</span>
            <span>{formatPrice(orderRow.totalAmount, orderRow.currency)}</span>
          </div>

          {orderRow.shippingLine1 && (
            <div className="mt-4 border-t border-gray-100 pt-3 text-sm text-gray-600">
              <p className="font-medium text-gray-700">Shipping to</p>
              <p>{orderRow.shippingName}</p>
              <p>{orderRow.shippingLine1}</p>
              {orderRow.shippingLine2 && <p>{orderRow.shippingLine2}</p>}
              <p>
                {orderRow.shippingCity} {orderRow.shippingPostalCode},{' '}
                {orderRow.shippingCountry}
              </p>
            </div>
          )}

          {orderRow.buyerEmail && (
            <p className="mt-4 border-t border-gray-100 pt-3 text-xs text-gray-500">
              Confirmation email: {orderRow.buyerEmail}
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
