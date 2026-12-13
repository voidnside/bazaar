import Link from 'next/link';
import {
  AccountChooser,
  CreateAccountForm,
  CreateStoreForm,
  ActivateStoreButton,
} from '@/components/dashboard-forms';
import { requireUser } from '@/modules/identity/session';
import {
  listMerchantAccounts,
} from '@/modules/merchant-accounts/service';
import { resolveActiveAccount } from '@/modules/merchant-accounts/active-account';
import { listStores } from '@/modules/stores/service';
import { resolveActiveStore } from '@/modules/stores/active-store';

export default async function DashboardPage() {
  const session = await requireUser();
  const accounts = await listMerchantAccounts(session.user.id);

  if (accounts.length === 0) {
    return (
      <section className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold">Welcome to Bazaar</h1>
        <p className="text-gray-600">
          Create your merchant account to start building stores.
        </p>
        <CreateAccountForm />
      </section>
    );
  }

  const ctx = await resolveActiveAccount(session.user.id);

  if (!ctx) {
    return (
      <section className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold">Choose a merchant account</h1>
        <AccountChooser accounts={accounts.map((row) => row.account)} />
        <p className="text-sm text-gray-500">
          Or{' '}
          <Link href="/dashboard/new-account" className="text-blue-600 hover:underline">
            create another merchant account
          </Link>
          .
        </p>
      </section>
    );
  }

  const activeAccount = accounts.find((row) => row.account.id === ctx.accountId);
  const stores = await listStores(ctx);
  const activeStore = await resolveActiveStore(ctx);

  return (
    <section className="flex flex-col gap-8">
      <div>
        <h1 className="text-xl font-semibold">
          {activeAccount?.account.name ?? 'Merchant account'}
        </h1>
        <p className="text-sm text-gray-600">
          {activeStore
            ? `Active store: ${activeStore.name}`
            : 'No active store selected.'}
        </p>
      </div>

      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-medium">Stores</h2>
          <Link
            href="/dashboard/stores/new"
            className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-500"
          >
            New store
          </Link>
        </div>

        {stores.length === 0 ? (
          <p className="rounded-md border border-dashed border-gray-300 p-6 text-sm text-gray-600">
            No stores yet. Create your first store to define a catalog and
            storefront.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {stores.map((store) => (
              <li
                key={store.id}
                className="flex items-center justify-between rounded-md border border-gray-200 bg-white px-4 py-3"
              >
                <div>
                  <p className="font-medium">{store.name}</p>
                  <p className="text-sm text-gray-500">/{store.slug}</p>
                </div>
                <div className="flex items-center gap-3">
                  <ActivateStoreButton
                    store={store}
                    active={activeStore?.id === store.id}
                  />
                  <Link
                    href={`/dashboard/stores/${store.id}`}
                    className="text-sm text-blue-600 hover:underline"
                  >
                    Settings
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="border-t border-gray-200 pt-6">
        <h2 className="mb-3 font-medium">Quick create</h2>
        <CreateStoreForm />
      </div>
    </section>
  );
}
