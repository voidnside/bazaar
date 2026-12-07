import { notFound, redirect } from 'next/navigation';
import { StoreSettingsForm } from '@/components/dashboard-forms';
import { requireUser } from '@/modules/identity/session';
import { resolveActiveAccount } from '@/modules/merchant-accounts/active-account';
import { getStore, getStoreSettings } from '@/modules/stores/service';
import { resolveActiveStore } from '@/modules/stores/active-store';

export default async function StoreSettingsPage({
  params,
}: {
  params: Promise<{ storeId: string }>;
}) {
  const { storeId } = await params;
  const session = await requireUser();
  const ctx = await resolveActiveAccount(session.user.id);
  if (!ctx) redirect('/dashboard');

  // Scoped by verified membership: a foreign store ID renders 404, not data.
  const store = await getStore(ctx, storeId);
  if (!store) notFound();

  const [settings, activeStore] = await Promise.all([
    getStoreSettings(store.id),
    resolveActiveStore(ctx),
  ]);

  return (
    <section className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <h1 className="text-xl font-semibold">{store.name}</h1>
        {activeStore?.id === store.id && (
          <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-medium text-green-700">
            Active store
          </span>
        )}
      </div>
      <StoreSettingsForm store={store} settings={settings} />
    </section>
  );
}
