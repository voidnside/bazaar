import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  ChangePasswordForm,
  RenameAccountForm,
} from '@/components/dashboard/settings-forms';
import { requireUser } from '@/modules/identity/session';
import { resolveActiveAccount } from '@/modules/merchant-accounts/active-account';
import { listMerchantAccounts } from '@/modules/merchant-accounts/service';

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ password?: string }>;
}) {
  const { password } = await searchParams;
  const session = await requireUser();
  const ctx = await resolveActiveAccount(session.user.id);
  if (!ctx) redirect('/dashboard?setup=account');

  const accounts = await listMerchantAccounts(session.user.id);
  const active = accounts.find((row) => row.account.id === ctx.accountId);

  return (
    <section className="flex max-w-2xl flex-col gap-8">
      <div>
        <h1 className="text-xl font-semibold">Settings</h1>
        <p className="text-sm text-gray-600">{session.user.email}</p>
      </div>

      {password === 'changed' && (
        <div
          className="rounded-md border border-green-200 bg-green-50 p-4 text-sm text-green-700"
          role="status"
        >
          Password updated. Other sessions were signed out.
        </div>
      )}

      <div className="rounded-md border border-gray-200 bg-white p-5">
        <h2 className="mb-1 font-medium">Merchant account</h2>
        <p className="mb-3 text-xs text-gray-500">
          The name shown across the dashboard and in reports.
        </p>
        <RenameAccountForm
          currentName={active?.account.name ?? 'Merchant account'}
        />
      </div>

      <div className="rounded-md border border-gray-200 bg-white p-5">
        <h2 className="mb-1 font-medium">Password</h2>
        <p className="mb-3 text-xs text-gray-500">
          Changing your password signs out other sessions.
        </p>
        <ChangePasswordForm />
      </div>

      <p className="text-sm text-gray-500">
        Need a reset instead?{' '}
        <Link
          href="/forgot-password"
          className="text-blue-600 hover:underline"
        >
          Forgot password
        </Link>
      </p>
    </section>
  );
}
