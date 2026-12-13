import type { Metadata } from 'next';
import { ResendVerificationForm } from '@/components/auth/flow-forms';
import { getEmailProvider } from '@/modules/email/provider';

export const metadata: Metadata = { title: 'Verify email · Bazaar' };
export const instant = false;

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string }>;
}) {
  const { email } = await searchParams;
  const isDevInbox = getEmailProvider().name === 'dev';

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-5 px-6 text-center">
      <h1 className="text-2xl font-bold">Check your email</h1>
      <p className="text-sm text-gray-600">
        We sent a verification link to{' '}
        <span className="font-medium">{email ?? 'your inbox'}</span>. Open it
        to activate your account, then sign in.
      </p>

      {email && <ResendVerificationForm email={email} />}

      {isDevInbox && (
        <p className="text-sm text-gray-500">
          Local development: no mail provider is configured — open the{' '}
          <a href="/dev/inbox" className="text-blue-600 hover:underline">
            dev inbox
          </a>{' '}
          to click the link.
        </p>
      )}
    </main>
  );
}
