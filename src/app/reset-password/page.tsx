import type { Metadata } from 'next';
import Link from 'next/link';
import { ResetPasswordForm } from '@/components/auth/flow-forms';

export const metadata: Metadata = { title: 'Set new password · Bazaar' };
export const instant = false;

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { token, error } = await searchParams;

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-5 px-6">
      <h1 className="text-2xl font-bold">Choose a new password</h1>

      {error ? (
        <p className="text-sm text-red-600">
          This reset link is invalid or has expired.{' '}
          <Link
            href="/forgot-password"
            className="text-blue-600 hover:underline"
          >
            Request a new one
          </Link>
          .
        </p>
      ) : token ? (
        <ResetPasswordForm token={token} />
      ) : (
        <p className="text-sm text-red-600">
          Missing reset token.{' '}
          <Link
            href="/forgot-password"
            className="text-blue-600 hover:underline"
          >
            Request a new link
          </Link>
          .
        </p>
      )}

      <Link href="/login" className="text-sm text-blue-600 hover:underline">
        Back to sign in
      </Link>
    </main>
  );
}
