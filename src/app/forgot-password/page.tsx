import type { Metadata } from 'next';
import Link from 'next/link';
import { ForgotPasswordForm } from '@/components/auth/flow-forms';
import { getEmailProvider } from '@/modules/email/provider';

export const metadata: Metadata = { title: 'Forgot password · Bazaar' };
export const instant = false;

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string }>;
}) {
  const { sent } = await searchParams;
  const isDevInbox = getEmailProvider().name === 'dev';

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-5 px-6">
      <h1 className="text-2xl font-bold">Reset your password</h1>

      {sent ? (
        <>
          <p className="text-sm text-gray-600">
            If an account exists for that address, a reset link is on its way.
            The link is valid for one hour.
          </p>
          {isDevInbox && (
            <p className="text-sm text-gray-500">
              Local development: open the{' '}
              <a href="/dev/inbox" className="text-blue-600 hover:underline">
                dev inbox
              </a>{' '}
              to click the link.
            </p>
          )}
        </>
      ) : (
        <ForgotPasswordForm />
      )}

      <Link href="/login" className="text-sm text-blue-600 hover:underline">
        Back to sign in
      </Link>
    </main>
  );
}
