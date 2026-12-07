import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CreateTypeForm } from '@/components/catalog/type-forms';
import { requireUser } from '@/modules/identity/session';
import { resolveActiveAccount } from '@/modules/merchant-accounts/active-account';
import { resolveActiveStore } from '@/modules/stores/active-store';
import { listProductTypes } from '@/modules/catalog/type-service';

export default async function ProductTypesPage() {
  const session = await requireUser();
  const ctx = await resolveActiveAccount(session.user.id);
  if (!ctx) redirect('/dashboard?setup=account');

  const store = await resolveActiveStore(ctx);
  if (!store) {
    return (
      <section className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold">Product types</h1>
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

  const types = await listProductTypes(ctx, store.id);

  return (
    <section className="flex flex-col gap-8">
      <div>
        <h1 className="text-xl font-semibold">Product types</h1>
        <p className="text-sm text-gray-600">
          {store.name} — define the attribute schema each product type uses.
        </p>
      </div>

      <div>
        <h2 className="mb-3 font-medium">Existing types</h2>
        {types.length === 0 ? (
          <p className="rounded-md border border-dashed border-gray-300 p-6 text-sm text-gray-600">
            No product types yet. Build one from blank below.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {types.map((type) => (
              <li
                key={type.id}
                className="flex items-center justify-between rounded-md border border-gray-200 bg-white px-4 py-3"
              >
                <span className="font-medium">{type.name}</span>
                <Link
                  href={`/dashboard/types/${type.id}`}
                  className="text-sm text-blue-600 hover:underline"
                >
                  Edit attributes
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="border-t border-gray-200 pt-6">
        <h2 className="mb-3 font-medium">New product type</h2>
        <CreateTypeForm />
      </div>
    </section>
  );
}
