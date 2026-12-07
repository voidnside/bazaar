import { notFound } from 'next/navigation';
import { cookies } from 'next/headers';
import { CategoryNav, StoreHeader } from '@/components/storefront/chrome';
import { FilterPanel } from '@/components/storefront/filter-panel';
import { ProductCard } from '@/components/storefront/product-card';
import { cartCookieName, getCartView } from '@/modules/cart/service';
import {
  getStoreBySlug,
  listFilterableDefs,
  listPublishedProducts,
  listStoreCategories,
  parseFilters,
} from '@/modules/storefront/service';

export default async function StoreLandingPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const sp = await searchParams;

  const storeRow = await getStoreBySlug(slug);
  if (!storeRow) notFound();

  const [categories, filterableDefs] = await Promise.all([
    listStoreCategories(storeRow.id),
    listFilterableDefs(storeRow.id),
  ]);

  const filters = parseFilters(filterableDefs, sp);
  const products = await listPublishedProducts(storeRow, { filters });

  const cookieStore = await cookies();
  const cartToken = cookieStore.get(cartCookieName(storeRow.id))?.value ?? null;
  const cartView = await getCartView(storeRow.id, cartToken);

  return (
    <div className="min-h-screen bg-gray-50">
      <StoreHeader storeRow={storeRow} cartCount={cartView?.lines.length ?? 0} />
      <CategoryNav storeRow={storeRow} categories={categories} />

      <main className="mx-auto max-w-5xl px-6 py-6">
        <div className="flex gap-8">
          <aside className="w-56 shrink-0">
            <FilterPanel storeSlug={storeRow.slug} defs={filterableDefs} params={sp} />
          </aside>

          <div className="flex-1">
            <h1 className="mb-4 text-xl font-semibold">
              {filters.length > 0 ? 'Filtered products' : 'All products'}
            </h1>

            {products.length === 0 ? (
              <p className="rounded-md border border-dashed border-gray-300 p-8 text-sm text-gray-600">
                {filters.length > 0
                  ? 'No products match the selected filters.'
                  : 'This store has no published products yet.'}
              </p>
            ) : (
              <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                {products.map((card) => (
                  <ProductCard key={card.product.id} storeSlug={storeRow.slug} card={card} />
                ))}
              </ul>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
