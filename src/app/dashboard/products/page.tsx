import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CreateProductForm } from '@/components/catalog/product-forms';
import { requireUser } from '@/modules/identity/session';
import { resolveActiveAccount } from '@/modules/merchant-accounts/active-account';
import { resolveActiveStore } from '@/modules/stores/active-store';
import { listProducts } from '@/modules/catalog/product-service';
import { listProductTypes } from '@/modules/catalog/type-service';
import { listCategories } from '@/modules/categories/service';

const STATE_BADGES: Record<string, string> = {
  draft: 'bg-gray-100 text-gray-600',
  published: 'bg-green-100 text-green-700',
  archived: 'bg-amber-100 text-amber-700',
};

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>;
}) {
  const { state } = await searchParams;

  const session = await requireUser();
  const ctx = await resolveActiveAccount(session.user.id);
  if (!ctx) redirect('/dashboard?setup=account');

  const store = await resolveActiveStore(ctx);
  if (!store) {
    return (
      <section className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold">Products</h1>
        <p className="text-sm text-gray-600">
          Select an active store first from the{' '}
          <Link href="/dashboard" className="text-blue-600 hover:underline">
            dashboard
          </Link>
          .
        </p>
      </section>
    );
  }

  const [products, types, categories] = await Promise.all([
    listProducts(ctx, store.id, state ? { state } : {}),
    listProductTypes(ctx, store.id),
    listCategories(ctx, store.id),
  ]);

  const filters = [
    { value: '', label: 'All' },
    { value: 'draft', label: 'Drafts' },
    { value: 'published', label: 'Published' },
    { value: 'archived', label: 'Archived' },
  ];

  return (
    <section className="flex flex-col gap-8">
      <div>
        <h1 className="text-xl font-semibold">Products</h1>
        <p className="text-sm text-gray-600">{store.name}</p>
      </div>

      <div className="flex gap-2">
        {filters.map((filter) => (
          <Link
            key={filter.value}
            href={
              filter.value
                ? `/dashboard/products?state=${filter.value}`
                : '/dashboard/products'
            }
            className={`rounded-full px-3 py-1 text-sm ${
              (state ?? '') === filter.value
                ? 'bg-blue-600 text-white'
                : 'bg-white text-gray-700 border border-gray-200'
            }`}
          >
            {filter.label}
          </Link>
        ))}
      </div>

      <div>
        <h2 className="mb-3 font-medium">Catalog</h2>
        {products.length === 0 ? (
          <p className="rounded-md border border-dashed border-gray-300 p-6 text-sm text-gray-600">
            No products yet.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {products.map((row) => (
              <li
                key={row.product.id}
                className="flex items-center justify-between rounded-md border border-gray-200 bg-white px-4 py-3"
              >
                <div>
                  <p className="font-medium">{row.product.name}</p>
                  <p className="text-sm text-gray-500">
                    /{row.product.slug} · {row.typeName}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {row.incomplete && (
                    <span
                      className="rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-700"
                      title="Missing required attributes"
                    >
                      Incomplete
                    </span>
                  )}
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs ${STATE_BADGES[row.product.publicationState] ?? ''}`}
                  >
                    {row.product.publicationState}
                  </span>
                  <Link
                    href={`/dashboard/products/${row.product.id}`}
                    className="text-sm text-blue-600 hover:underline"
                  >
                    Edit
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="border-t border-gray-200 pt-6">
        <h2 className="mb-3 font-medium">New product</h2>
        {types.length === 0 ? (
          <p className="text-sm text-gray-600">
            Create a{' '}
            <Link
              href="/dashboard/types"
              className="text-blue-600 hover:underline"
            >
              product type
            </Link>{' '}
            first — products need a type.
          </p>
        ) : (
          <CreateProductForm types={types} categories={categories} />
        )}
      </div>
    </section>
  );
}
