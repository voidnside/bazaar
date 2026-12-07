import { redirect } from 'next/navigation';
import { CreateStoreForm } from '@/components/dashboard-forms';
import { requireUser } from '@/modules/identity/session';
import { resolveActiveAccount } from '@/modules/merchant-accounts/active-account';

export default async function NewStorePage() {
  const session = await requireUser();
  const ctx = await resolveActiveAccount(session.user.id);
  if (!ctx) redirect('/dashboard');

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Create a store</h1>
      <p className="text-sm text-gray-600">
        Each store has its own slug, branding, catalog, and orders.
      </p>
      <CreateStoreForm />
    </section>
  );
}
