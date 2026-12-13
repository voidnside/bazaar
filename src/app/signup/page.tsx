import type { Metadata } from 'next';
import { AuthForm } from '@/components/auth-form';

export const metadata: Metadata = { title: 'Create account · Bazaar' };

export default function SignupPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center gap-6 px-6">
      <h1 className="text-2xl font-bold">Create your account</h1>
      <AuthForm mode="signup" />
    </main>
  );
}
