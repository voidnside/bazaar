import { redirect } from 'next/navigation';
import { ConnectPaymentButton } from '@/components/dashboard/payments';
import { requireUser } from '@/modules/identity/session';
import { resolveActiveAccount } from '@/modules/merchant-accounts/active-account';
import { listMerchantAccounts } from '@/modules/merchant-accounts/service';
import { getPaymentConnection } from '@/modules/payments/actions';

export default async function PaymentsPage() {
  const session = await requireUser();
  const ctx = await resolveActiveAccount(session.user.id);
  if (!ctx) redirect('/dashboard?setup=account');

  const [connection, accounts] = await Promise.all([
    getPaymentConnection(ctx.accountId),
    listMerchantAccounts(session.user.id),
  ]);
  const activeAccount = accounts.find((row) => row.account.id === ctx.accountId);

  return (
    <section className="flex max-w-2xl flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold">Payments</h1>
        <p className="text-sm text-gray-600">
          One payment account is shared by every store under{' '}
          {activeAccount?.account.name ?? 'this merchant account'}
          {' '}(ADR 0004). The connected account is the merchant of record
          for all charges (ADR 0014).
        </p>
      </div>

      <div className="rounded-md border border-gray-200 bg-white p-5">
        {connection ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium text-gray-700">
              Connected{' '}
              <span className="ml-1 rounded bg-green-100 px-2 py-0.5 text-xs text-green-700">
                {connection.status}
              </span>
            </p>
            <p className="font-mono text-sm text-gray-500">
              {connection.providerAccountId}
            </p>
            <p className="text-xs text-gray-400">
              Provider: {connection.provider}
              {connection.provider === 'dev'
                ? ' (simulated Express account — set STRIPE_SECRET_KEY for real onboarding)'
                : ''}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-gray-600">
              No payment account connected yet. Checkouts are blocked until one
              is connected.
            </p>
            <ConnectPaymentButton />
          </div>
        )}
      </div>

      <div className="rounded-md border border-gray-200 bg-white p-5 text-sm text-gray-600">
        <p className="mb-2 font-medium text-gray-700">How charges work</p>
        <ul className="list-disc pl-5">
          <li>Direct charges: each checkout is created on the connected account.</li>
          <li>No platform application fee through launch (ADR 0014).</li>
          <li>Refunds and chargebacks settle against the merchant balance.</li>
        </ul>
      </div>
    </section>
  );
}
