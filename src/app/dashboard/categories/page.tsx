import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  CategoryRow,
  CreateCategoryForm,
} from '@/components/dashboard/category-forms';
import { flattenCategories } from '@/modules/categories/tree';
import { requireUser } from '@/modules/identity/session';
import { resolveActiveAccount } from '@/modules/merchant-accounts/active-account';
import { resolveActiveStore } from '@/modules/stores/active-store';
import { listCategories } from '@/modules/categories/service';

export default async function CategoriesPage() {
  const session = await requireUser();
  const ctx = await resolveActiveAccount(session.user.id);
  if (!ctx) redirect('/dashboard?setup=account');

  const store = await resolveActiveStore(ctx);
  if (!store) {
    return (
      <section className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold">Categories</h1>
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

  const categories = await listCategories(ctx, store.id);
  const flat = flattenCategories(categories);

  return (
    <section className="flex flex-col gap-8">
      <div>
        <h1 className="text-xl font-semibold">Categories</h1>
        <p className="text-sm text-gray-600">
          {store.name} — nested navigation for the storefront. Products hold
          one primary category each.
        </p>
      </div>

      <div>
        <h2 className="mb-3 font-medium">Category tree</h2>
        {flat.length === 0 ? (
          <p className="rounded-md border border-dashed border-gray-300 p-6 text-sm text-gray-600">
            No categories yet.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {flat.map(({ category, depth }) => (
              <CategoryRow key={category.id} category={category} depth={depth} />
            ))}
          </ul>
        )}
      </div>

      <div className="border-t border-gray-200 pt-6">
        <h2 className="mb-3 font-medium">New category</h2>
        <CreateCategoryForm categories={categories} />
      </div>
    </section>
  );
}
