import Link from 'next/link';

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center gap-6 px-6 text-center">
      <h1 className="text-4xl font-bold tracking-tight">Bazaar</h1>
      <p className="max-w-xl text-gray-600">
        A hosted, multi-merchant ecommerce platform. Each merchant account
        manages multiple stores, each with its own catalog, branding, and
        orders.
      </p>
      <div className="flex gap-3">
        <Link
          href="/signup"
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500"
        >
          Create an account
        </Link>
        <Link
          href="/login"
          className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-50"
        >
          Sign in
        </Link>
      </div>
    </main>
  );
}
