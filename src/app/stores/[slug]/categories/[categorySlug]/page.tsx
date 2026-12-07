import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cookies } from 'next/headers';
import { CategoryNav, StoreHeader } from '@/components/storefront/chrome';
import { ProductCard } from '@/components/storefront/product-card';
import { cartCookieName, getCartView } from '@/modules/cart/service';
import {
  categoryWithDescendants,
  getStoreBySlug,
  listPublishedProducts,
  listStoreCategories,
} from '@/modules/storefront/service';

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ slug: string; categorySlug: string }>;
}) {
  const { slug, categorySlug } = await params;

  const storeRow = await getStoreBySlug(slug);
  if (!storeRow) notFound();

  const categories = await listStoreCategories(storeRow.id);
  const rootCategory = categories.find((entry) => entry.slug === categorySlug);
  if (!rootCategory) notFound();

  // Products in this category and all of its descendants (ADR 0022).
  const { ids } = await categoryWithDescendants(storeRow.id, rootCategory.id);
  const products = await listPublishedProducts(storeRow, { categoryIds: ids });

  const children = categories.filter((entry) => entry.parentId === rootCategory.id);

  const cookieStore = await cookies();
  const cartToken = cookieStore.get(cartCookieName(storeRow.id))?.value ?? null;
  const cartView = await getCartView(storeRow.id, cartToken);

  return (
    <div className="min-h-screen bg-gray-50">
      <StoreHeader storeRow={storeRow} cartCount={cartView?.lines.length ?? 0} />
      <CategoryNav
        storeRow={storeRow}
        categories={categories}
        activeId={rootCategory.id}
      />

      <main className="mx-auto max-w-5xl px-6 py-6">
        <h1 className="text-xl font-semibold">{rootCategory.name}</h1>

        {children.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {children.map((child) => (
              <Link
                key={child.id}
                href={`/stores/${storeRow.slug}/categories/${child.slug}`}
                className="rounded-full border border-gray-200 bg-white px-3 py-1 text-sm text-gray-700 hover:bg-gray-50"
              >
                {child.name} →
              </Link>
            ))}
          </div>
        )}

        <div className="mt-6">
          {products.length === 0 ? (
            <p className="rounded-md border border-dashed border-gray-300 p-8 text-sm text-gray-600">
              No published products in this category.
            </p>
          ) : (
            <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {products.map((card) => (
                <ProductCard key={card.product.id} storeSlug={storeRow.slug} card={card} />
              ))}
            </ul>
          )}
        </div>
      </main>
    </div>
  );
}
