'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import * as z from 'zod';
import { auth } from './auth';

export type AuthFormState = {
  errors?: { name?: string[]; email?: string[]; password?: string[] };
  message?: string;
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

  redirect('/dashboard');
}

export async function login(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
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
  } catch {
    return { message: 'Invalid email or password.' };
  }

  redirect('/dashboard');
}

export async function logout(): Promise<void> {
  await auth.api.signOut({ headers: await headers() });
  redirect('/login');
}
