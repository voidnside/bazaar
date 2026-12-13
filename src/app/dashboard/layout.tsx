import Link from 'next/link';
import type { Metadata } from 'next';
import { logout } from '@/modules/identity/actions';
import { getSession } from '@/modules/identity/session';

export const metadata: Metadata = { title: 'Dashboard · Bazaar' };

// The dashboard reads the session cookie at request time; allow blocking.
export const instant = false;

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Display-only; authorization happens in each page close to its data.
  const session = await getSession();

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-3">
          <Link href="/dashboard" className="font-semibold">
            Bazaar
          </Link>
          <div className="flex items-center gap-4 text-sm">
            <nav className="flex items-center gap-4">
              <Link href="/dashboard" className="text-gray-700 hover:text-black">
                Dashboard
              </Link>
              <Link
                href="/dashboard/orders"
                className="text-gray-700 hover:text-black"
              >
                Orders
              </Link>
              <Link
                href="/dashboard/products"
                className="text-gray-700 hover:text-black"
              >
                Products
              </Link>
              <Link
                href="/dashboard/types"
                className="text-gray-700 hover:text-black"
              >
                Product types
              </Link>
              <Link
                href="/dashboard/categories"
                className="text-gray-700 hover:text-black"
              >
                Categories
              </Link>
              <Link
                href="/dashboard/payments"
                className="text-gray-700 hover:text-black"
              >
                Payments
              </Link>
              <Link
                href="/dashboard/settings"
                className="text-gray-700 hover:text-black"
              >
                Settings
              </Link>
            </nav>
            {session && (
              <span className="text-gray-600">{session.user.email}</span>
            )}
            <form action={logout}>
              <button
                type="submit"
                className="text-gray-700 hover:text-black hover:underline"
              >
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-6 py-8">{children}</main>
    </div>
  );
}
