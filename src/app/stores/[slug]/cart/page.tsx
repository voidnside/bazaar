import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cookies } from 'next/headers';
import { StoreHeader } from '@/components/storefront/chrome';
import {
  removeCartLineAction,
  updateCartLineAction,
} from '@/modules/storefront/actions';
import { formatPrice } from '@/modules/storefront/render';
import {
  cartCookieName,
  getCartView,
  type CartIssue,
} from '@/modules/cart/service';
import { getStoreBySlug } from '@/modules/storefront/service';

const ISSUE_TEXT: Record<CartIssue, string> = {
  unavailable: 'No longer available',
  insufficient_stock: 'Not enough stock',
  price_changed: 'Price changed since you added it',
};

function combinationLabel(combination: Record<string, string>): string {
  const entries = Object.entries(combination);
  if (entries.length === 0) return 'Standard';
  return entries.map(([name, value]) => `${name}: ${value}`).join(' · ');
}

export default async function CartPage({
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

  const lines = cartView?.lines ?? [];
  const blockingIssues = lines.filter((entry) =>
    entry.issues.some((issue) => issue === 'unavailable' || issue === 'insufficient_stock'),
  );

  return (
    <div className="min-h-screen bg-gray-50">
      <StoreHeader storeRow={storeRow} cartCount={lines.length} />

      <main className="mx-auto max-w-3xl px-6 py-6">
        <h1 className="mb-1 text-xl font-semibold">Cart</h1>
        <p className="mb-6 text-sm text-gray-500">
          Prices and availability are revalidated against the current catalog
          before checkout.
        </p>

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
        ) : (
          <>
            <ul className="flex flex-col gap-3">
              {lines.map((entry) => {
                const unavailable = entry.issues.includes('unavailable');
                return (
                  <li
                    key={entry.line.id}
                    className={`rounded-md border bg-white p-4 ${
                      unavailable ? 'border-red-200 opacity-70' : 'border-gray-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <Link
                          href={`/stores/${storeRow.slug}/products/${entry.product.slug}`}
                          className="font-medium hover:underline"
                        >
                          {entry.product.name}
                        </Link>
                        <p className="text-sm text-gray-500">
                          {combinationLabel(entry.variant.combination)} ·{' '}
                          {entry.variant.sku}
                        </p>
                      </div>
                      <p className="text-sm font-medium">
                        {formatPrice(
                          entry.variant.priceAmount,
                          storeRow.currency,
                        )}
                      </p>
                    </div>

                    {entry.issues.length > 0 && (
                      <ul className="mt-2 flex flex-wrap gap-2">
                        {entry.issues.map((issue) => (
                          <li
                            key={issue}
                            className="rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-800"
                          >
                            {ISSUE_TEXT[issue]}
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="mt-3 flex items-center gap-3">
                      {!unavailable && (
                        <form
                          action={updateCartLineAction}
                          className="flex items-center gap-2"
                        >
                          <input
                            type="hidden"
                            name="storeSlug"
                            value={storeRow.slug}
                          />
                          <input type="hidden" name="lineId" value={entry.line.id} />
                          <input
                            type="number"
                            name="quantity"
                            defaultValue={entry.line.quantity}
                            min={0}
                            max={999}
                            className="w-16 rounded-md border border-gray-300 px-2 py-1 text-sm"
                          />
                          <button
                            type="submit"
                            className="rounded-md border border-gray-300 px-2 py-1 text-sm hover:bg-gray-50"
                          >
                            Update
                          </button>
                        </form>
                      )}
                      <form action={removeCartLineAction}>
                        <input
                          type="hidden"
                          name="storeSlug"
                          value={storeRow.slug}
                        />
                        <input type="hidden" name="lineId" value={entry.line.id} />
                        <button
                          type="submit"
                          className="text-sm text-red-600 hover:underline"
                        >
                          Remove
                        </button>
                      </form>
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="mt-6 flex items-center justify-between border-t border-gray-200 pt-4">
              <div>
                <p className="text-sm text-gray-500">
                  Subtotal
                  {(() => {
                    const excluded = lines.filter((entry) =>
                      entry.issues.includes('unavailable'),
                    ).length;
                    return excluded > 0
                      ? ` (excludes ${excluded} unavailable item${excluded > 1 ? 's' : ''})`
                      : '';
                  })()}
                </p>
                <p className="text-lg font-semibold">
                  {formatPrice(cartView?.subtotalAmount ?? 0, storeRow.currency)}
                </p>
              </div>
              {blockingIssues.length > 0 ? (
                <button
                  type="button"
                  disabled
                  title="Resolve flagged items first"
                  className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white opacity-50"
                >
                  Checkout
                </button>
              ) : (
                <Link
                  href={`/stores/${storeRow.slug}/checkout`}
                  className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500"
                >
                  Checkout
                </Link>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
