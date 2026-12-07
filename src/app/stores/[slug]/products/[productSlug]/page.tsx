import Link from 'next/link';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { cookies } from 'next/headers';
import { StoreHeader } from '@/components/storefront/chrome';
import { AddToCartButton } from '@/components/storefront/add-to-cart';
import { cartCookieName, getCartView } from '@/modules/cart/service';
import { listAttributes } from '@/modules/catalog/type-service';
import { formatPrice, renderAttributeValue } from '@/modules/storefront/render';
import {
  getPublishedProduct,
  getStoreBySlug,
} from '@/modules/storefront/service';
import type { Variant } from '@/db/schema';

function stockLabel(variant: Variant): { text: string; available: boolean } {
  if (variant.fulfillmentMode === 'digital') {
    return { text: 'Digital — available after payment', available: true };
  }
  const stock = variant.stock ?? 0;
  if (stock <= 0) return { text: 'Out of stock', available: false };
  return { text: `In stock (${stock})`, available: true };
}

function combinationLabel(variant: Variant): string {
  const entries = Object.entries(variant.combination);
  if (entries.length === 0) return 'Standard';
  return entries.map(([name, value]) => `${name}: ${value}`).join(' · ');
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string; productSlug: string }>;
}) {
  const { slug, productSlug } = await params;

  const storeRow = await getStoreBySlug(slug);
  if (!storeRow) notFound();

  const detail = await getPublishedProduct(storeRow.id, productSlug);
  if (!detail) notFound();

  const defs = await listAttributes(detail.product.productTypeId);

  const cookieStore = await cookies();
  const cartToken = cookieStore.get(cartCookieName(storeRow.id))?.value ?? null;
  const cartView = await getCartView(storeRow.id, cartToken);

  const visibleDefs = defs.filter((def) => def.visible && !def.archived);

  return (
    <div className="min-h-screen bg-gray-50">
      <StoreHeader storeRow={storeRow} cartCount={cartView?.lines.length ?? 0} />

      <main className="mx-auto max-w-5xl px-6 py-6">
        <p className="mb-4 text-sm text-gray-500">
          <Link href={`/stores/${storeRow.slug}`} className="hover:underline">
            {storeRow.name}
          </Link>
          {detail.categoryName && <> / {detail.categoryName}</>}
        </p>

        <div className="grid gap-8 md:grid-cols-2">
          <div>
            {detail.images.length > 0 ? (
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-md bg-gray-100">
                <Image
                  src={`/api/media/${detail.images[0].id}`}
                  alt={detail.product.name}
                  fill
                  sizes="(max-width: 768px) 100vw, 50vw"
                  className="object-cover"
                  priority
                />
              </div>
            ) : (
              <div className="flex h-64 w-full items-center justify-center rounded-md bg-gray-100 text-gray-600">
                No image
              </div>
            )}
            {detail.images.length > 1 && (
              <div className="mt-2 flex gap-2">
                {detail.images.slice(1).map((image) => (
                  <Image
                    key={image.id}
                    src={`/api/media/${image.id}`}
                    alt=""
                    width={64}
                    height={64}
                    className="h-16 w-16 rounded object-cover"
                  />
                ))}
              </div>
            )}
          </div>

          <div>
            <h1 className="text-2xl font-semibold">{detail.product.name}</h1>
            <p className="mt-1 text-sm text-gray-500">{detail.typeName}</p>

            {detail.product.description && (
              <p className="mt-4 text-gray-700">{detail.product.description}</p>
            )}

            {visibleDefs.length > 0 && (
              <dl className="mt-4 grid grid-cols-1 gap-1 border-t border-gray-200 pt-4 text-sm">
                {visibleDefs.map((def) => (
                  <div key={def.id} className="flex gap-2">
                    <dt className="w-40 text-gray-500">{def.label}</dt>
                    <dd className="font-medium">
                      {renderAttributeValue(def, detail.product.values[def.id])}
                    </dd>
                  </div>
                ))}
              </dl>
            )}

            <div className="mt-6 border-t border-gray-200 pt-4">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-gray-500">
                    <th className="pb-2 font-medium">Option</th>
                    <th className="pb-2 font-medium">Price</th>
                    <th className="pb-2 font-medium">Availability</th>
                    <th className="pb-2 font-medium">Cart</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.variants.map((variant) => {
                    const stock = stockLabel(variant);
                    return (
                      <tr key={variant.id} className="border-t border-gray-100">
                        <td className="py-2">{combinationLabel(variant)}</td>
                        <td className="py-2">
                          {formatPrice(variant.priceAmount, storeRow.currency)}
                        </td>
                        <td className="py-2">
                          <span
                            className={
                              stock.available
                                ? 'text-green-700'
                                : 'text-gray-500'
                            }
                          >
                            {stock.text}
                          </span>
                        </td>
                        <td className="py-2">
                          <AddToCartButton
                            storeSlug={storeRow.slug}
                            variantId={variant.id}
                            disabled={!stock.available}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <p className="mt-4 text-xs text-gray-500">
              Physical items ship after payment; digital items unlock
              immediately after payment is confirmed.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
