import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cookies } from 'next/headers';
import { StoreHeader } from '@/components/storefront/chrome';
import { CheckoutForm } from '@/components/storefront/checkout-form';
import { cartCookieName, getCartView } from '@/modules/cart/service';
import { getStoreBySlug } from '@/modules/storefront/service';
import { getPaymentConnection } from '@/modules/payments/actions';
import { formatPrice } from '@/modules/storefront/render';
import { eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { storeSettings } from '@/db/schema';

export default async function CheckoutPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const storeRow = await getStoreBySlug(slug);
  if (!storeRow) notFound();

  const cookieStore = await cookies();
  const cartToken = cookieStore.get(cartCookieName(storeRow.id))?.value ?? null;
  const cartView = await getCartView(storeRow.id, cartToken);

  const [settings] = await db
    .select()
    .from(storeSettings)
    .where(eq(storeSettings.storeId, storeRow.id))
    .limit(1);

  const connection = await getPaymentConnection(storeRow.accountId);

  const lines = cartView?.lines ?? [];
  const hasPhysical = lines.some(
    (entry) => entry.variant.fulfillmentMode === 'physical',
  );
  const blocking = lines.filter((entry) =>
    entry.issues.some((issue) => issue === 'unavailable' || issue === 'insufficient_stock'),
  );
  const shippingAmount = hasPhysical ? (settings?.shippingAmount ?? 0) : 0;
  const subtotal = cartView?.subtotalAmount ?? 0;
  const total = subtotal + shippingAmount;

  return (
    <div className="min-h-screen bg-gray-50">
      <StoreHeader storeRow={storeRow} cartCount={lines.length} />

      <main className="mx-auto max-w-2xl px-6 py-6">
        <p className="mb-4 text-sm text-gray-500">
          <Link
            href={`/stores/${storeRow.slug}/cart`}
            className="hover:underline"
          >
            Cart
          </Link>{' '}
          / Checkout
        </p>
        <h1 className="mb-4 text-xl font-semibold">Checkout</h1>

        {lines.length === 0 ? (
          <div className="rounded-md border border-dashed border-gray-300 p-8 text-center text-sm text-gray-600">
            Your cart is empty.{' '}
            <Link
              href={`/stores/${storeRow.slug}`}
              className="text-blue-600 hover:underline"
            >
              Continue shopping
            </Link>
          </div>
        ) : !connection ? (
          <div className="rounded-md border border-amber-200 bg-amber-50 p-6 text-sm text-amber-800">
            This store has no connected payment account yet. The merchant must
            connect one from the{' '}
            <Link href="/dashboard/payments" className="underline">
              payments settings
            </Link>{' '}
            before checkout can start.
          </div>
        ) : blocking.length > 0 ? (
          <div className="rounded-md border border-red-200 bg-red-50 p-6 text-sm text-red-700">
            Some items are no longer purchasable.{' '}
            <Link
              href={`/stores/${storeRow.slug}/cart`}
              className="underline"
            >
              Review your cart
            </Link>
            .
          </div>
        ) : (
          <div className="grid gap-8 md:grid-cols-2">
            <CheckoutForm
              storeSlug={storeRow.slug}
              hasPhysical={hasPhysical}
            />

            <div className="rounded-md border border-gray-200 bg-white p-4">
              <p className="mb-3 text-sm font-semibold text-gray-700">
                Order summary
              </p>
              <ul className="mb-3 flex flex-col gap-2 text-sm">
                {lines.map((entry) => (
                  <li key={entry.line.id} className="flex justify-between gap-3">
                    <span>
                      {entry.product.name} × {entry.line.quantity}
                      {entry.issues.includes('price_changed') && (
                        <span className="ml-1 text-xs text-amber-700">
                          price updated
                        </span>
                      )}
                    </span>
                    <span>
                      {formatPrice(
                        entry.variant.priceAmount * entry.line.quantity,
                        storeRow.currency,
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="flex justify-between border-t border-gray-100 pt-2 text-sm">
                <span>Subtotal</span>
                <span>{formatPrice(subtotal, storeRow.currency)}</span>
              </div>
              {hasPhysical && (
                <div className="flex justify-between text-sm">
                  <span>Shipping</span>
                  <span>
                    {shippingAmount === 0
                      ? 'Free'
                      : formatPrice(shippingAmount, storeRow.currency)}
                  </span>
                </div>
              )}
              <div className="mt-2 flex justify-between border-t border-gray-100 pt-2 font-semibold">
                <span>Total</span>
                <span>{formatPrice(total, storeRow.currency)}</span>
              </div>
              <p className="mt-3 text-xs text-gray-500">
                Payment is confirmed by a signed provider webhook — the return
                redirect alone never marks this order paid.
              </p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
