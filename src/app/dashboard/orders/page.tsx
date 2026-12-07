import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireUser } from '@/modules/identity/session';
import { resolveActiveAccount } from '@/modules/merchant-accounts/active-account';
import { resolveActiveStore } from '@/modules/stores/active-store';
import { listOrders } from '@/modules/fulfillment/service';
import { formatPrice } from '@/modules/storefront/render';

const STATE_BADGES: Record<string, string> = {
  pending: 'bg-amber-100 text-amber-700',
  paid: 'bg-green-100 text-green-700',
  cancelled: 'bg-gray-100 text-gray-600',
  refunded: 'bg-red-100 text-red-700',
};

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>;
}) {
  const { state } = await searchParams;

  const session = await requireUser();
  const ctx = await resolveActiveAccount(session.user.id);
  if (!ctx) redirect('/dashboard?setup=account');

  const storeRow = await resolveActiveStore(ctx);
  if (!storeRow) {
    return (
      <section className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold">Orders</h1>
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

  const orders = await listOrders(ctx, storeRow.id, state ? { state } : {});

  const filters = [
    { value: '', label: 'All' },
    { value: 'pending', label: 'Pending' },
    { value: 'paid', label: 'Paid' },
    { value: 'refunded', label: 'Refunded' },
    { value: 'cancelled', label: 'Cancelled' },
  ];

  return (
    <section className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold">Orders</h1>
        <p className="text-sm text-gray-600">{storeRow.name}</p>
      </div>

      <div className="flex gap-2">
        {filters.map((filter) => (
          <Link
            key={filter.value}
            href={
              filter.value
                ? `/dashboard/orders?state=${filter.value}`
                : '/dashboard/orders'
            }
            className={`rounded-full px-3 py-1 text-sm ${
              (state ?? '') === filter.value
                ? 'bg-blue-600 text-white'
                : 'border border-gray-200 bg-white text-gray-700'
            }`}
          >
            {filter.label}
          </Link>
        ))}
      </div>

      {orders.length === 0 ? (
        <p className="rounded-md border border-dashed border-gray-300 p-6 text-sm text-gray-600">
          No orders yet.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {orders.map(({ order, lines }) => {
            const physical = lines.filter(
              (line) => line.fulfillmentMode === 'physical',
            );
            const unfulfilled = physical.filter(
              (line) => line.fulfillmentState === 'unfulfilled',
            ).length;

            return (
              <li
                key={order.id}
                className="flex items-center justify-between rounded-md border border-gray-200 bg-white px-4 py-3"
              >
                <div>
                  <p className="font-medium">
                    {order.buyerEmail ?? 'Guest'} ·{' '}
                    {formatPrice(order.totalAmount, order.currency)}
                  </p>
                  <p className="text-sm text-gray-500">
                    {new Date(order.createdAt).toLocaleString()} ·{' '}
                    {lines.length} line{lines.length === 1 ? '' : 's'}
                    {physical.length > 0 &&
                      ` · ${unfulfilled > 0 ? `${unfulfilled} awaiting fulfillment` : 'all fulfilled'}`}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs ${STATE_BADGES[order.state] ?? ''}`}
                  >
                    {order.state}
                  </span>
                  <Link
                    href={`/dashboard/orders/${order.id}`}
                    className="text-sm text-blue-600 hover:underline"
                  >
                    View
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
