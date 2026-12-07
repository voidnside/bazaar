'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import * as z from 'zod';
import { checkRateLimit } from '@/lib/rate-limit';
import { auth } from './auth';

export type AuthFormState = {
  errors?: {
    name?: string[];
    email?: string[];
    password?: string[];
    currentPassword?: string[];
  };
  message?: string;
  success?: boolean;
} | null;

const signupSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters'),
  email: z.string().trim().email('Enter a valid email address'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be at most 128 characters'),
});

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

async function requestIdentity(): Promise<string> {
  const headerStore = await headers();
  const ip =
    headerStore.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    headerStore.get('x-real-ip') ??
    'unknown';
  return ip;
}

function messageFromError(error: unknown): string {
  if (error && typeof error === 'object') {
    const body = (error as { body?: { message?: string } }).body;
    if (body?.message) return body.message;
    const message = (error as { message?: string }).message;
    if (message) return message;
  }
  return 'Something went wrong. Please try again.';
}

export async function signup(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const ip = await requestIdentity();
  const limited = checkRateLimit('signup', ip, { limit: 5, windowMs: 60_000 });
  if (!limited.allowed) {
    return { message: 'Too many attempts. Please wait a minute and try again.' };
  }

  const parsed = signupSchema.safeParse({
    name: formData.get('name'),
    email: formData.get('email'),
    password: formData.get('password'),
  });

  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  try {
    await auth.api.signUpEmail({
      body: parsed.data,
      headers: await headers(),
    });
  } catch (error) {
    return { message: messageFromError(error) };
  }

  // requireEmailVerification: no session until the email link is opened.
  redirect(`/verify-email?email=${encodeURIComponent(parsed.data.email)}`);
}

export async function login(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const ip = await requestIdentity();
  const limited = checkRateLimit('login', `${ip}:${email}`, {
    limit: 5,
    windowMs: 60_000,
  });
  if (!limited.allowed) {
    return { message: 'Too many attempts. Please wait a minute and try again.' };
  }

  const parsed = loginSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  });

  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  try {
    await auth.api.signInEmail({
      body: parsed.data,
      headers: await headers(),
    });
  } catch (error) {
    const detail = messageFromError(error);
    if (/verif/i.test(detail)) {
      return {
        message:
          'Please verify your email first — open the link we sent you.',
      };
    }
    return { message: 'Invalid email or password.' };
  }

  redirect('/dashboard');
}

export async function logout(): Promise<void> {
  await auth.api.signOut({ headers: await headers() });
  redirect('/login');
}

// --- Password reset (ADR 0020) ---------------------------------------------

export async function requestPasswordResetAction(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const ip = await requestIdentity();
  const limited = checkRateLimit('reset-request', `${ip}:${email}`, {
    limit: 3,
    windowMs: 60_000,
  });
  if (!limited.allowed) {
    return { message: 'Too many attempts. Please wait a minute and try again.' };
  }

  const parsed = z
    .string()
    .trim()
    .email('Enter a valid email address')
    .safeParse(formData.get('email'));
  if (!parsed.success) {
    return { errors: { email: [parsed.error.issues[0].message] } };
  }

  // Always the same response: never reveals whether the account exists.
  await auth.api.requestPasswordReset({
    body: { email: parsed.data, redirectTo: '/reset-password' },
    headers: await headers(),
  });

  redirect('/forgot-password?sent=1');
}

export async function resetPasswordAction(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const ip = await requestIdentity();
  const limited = checkRateLimit('reset-submit', ip, { limit: 5, windowMs: 60_000 });
  if (!limited.allowed) {
    return { message: 'Too many attempts. Please wait a minute and try again.' };
  }

  const token = String(formData.get('token') ?? '');
  const parsed = signupSchema
    .pick({ password: true })
    .safeParse({ password: formData.get('password') });
  if (!token) return { message: 'Missing reset link. Request a new one.' };
  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  try {
    await auth.api.resetPassword({
      body: { newPassword: parsed.data.password, token },
      headers: await headers(),
    });
  } catch (error) {
    return {
      message:
        /expired|invalid/i.test(messageFromError(error))
          ? 'This reset link is invalid or has expired. Request a new one.'
          : messageFromError(error),
    };
  }

  redirect('/login?reset=1');
}

export async function resendVerificationAction(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const ip = await requestIdentity();
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const limited = checkRateLimit('verify-resend', `${ip}:${email}`, {
    limit: 3,
    windowMs: 60_000,
  });
  if (!limited.allowed) {
    return { message: 'Too many attempts. Please wait a minute and try again.' };
  }

  const parsed = z
    .string()
    .trim()
    .email()
    .safeParse(formData.get('email'));
  if (!parsed.success) return { message: 'Invalid email address.' };

  await auth.api.sendVerificationEmail({
    body: { email: parsed.data, callbackURL: '/login' },
    headers: await headers(),
  });

  return { message: 'Verification email sent again.' };
}

// --- Change password while signed in (ADR 0020) -----------------------------

export async function changePasswordAction(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect('/login');

  const ip = await requestIdentity();
  const limited = checkRateLimit('change-password', `${ip}:${session.user.id}`, {
    limit: 5,
    windowMs: 60_000,
  });
  if (!limited.allowed) {
    return { message: 'Too many attempts. Please wait a minute and try again.' };
  }

  const parsed = z
    .object({
      currentPassword: z.string().min(1, 'Enter your current password'),
      password: z
        .string()
        .min(8, 'Password must be at least 8 characters')
        .max(128),
    })
    .safeParse({
      currentPassword: formData.get('currentPassword'),
      password: formData.get('password'),
    });
  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  try {
    await auth.api.changePassword({
      body: {
        currentPassword: parsed.data.currentPassword,
        newPassword: parsed.data.password,
        revokeOtherSessions: true,
      },
      headers: await headers(),
    });
  } catch (error) {
    const detail = messageFromError(error);
    // New-password policy failures belong to the new field; anything else is
    // a wrong current password (better-auth says "Invalid password").
    if (/weak|pwned|breached|least|too short/i.test(detail)) {
      return { errors: { password: [detail] } };
    }
    return { errors: { currentPassword: ['Current password is incorrect.'] } };
  }

  // revokeOtherSessions rotates the session; drop the cached session cookie
  // so the next read uses the fresh token instead of the deleted session.
  const cookieStore = await cookies();
  cookieStore.delete('better-auth.session_data');

  // Post/Redirect/Get: a fresh load with the new cookie renders the
  // confirmation, instead of an in-place re-render racing the rotation.
  redirect('/dashboard/settings?password=changed');
}
