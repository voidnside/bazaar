'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import * as z from 'zod';
import { requireUser } from '@/modules/identity/session';
import {
  resolveActiveAccount,
  setActiveAccountId,
} from '@/modules/merchant-accounts/active-account';
import {
  createMerchantAccount,
  NotFoundError,
  requireMembership,
} from '@/modules/merchant-accounts/service';
import { createStore, getStore, updateStore } from './service';
import { setActiveStoreId } from './active-store';
import { createStoreSchema, updateStoreSchema } from './validation';

export type StoreFormState = {
  errors?: {
    name?: string[];
    slug?: string[];
    logoUrl?: string[];
    colorPrimary?: string[];
    colorAccent?: string[];
    currency?: string[];
  };
  message?: string;
  success?: boolean;
} | null;

function fieldErrors(error: z.ZodError): StoreFormState {
  return { errors: error.flatten().fieldErrors };
}

async function requireAccountContext() {
  const session = await requireUser();
  const ctx = await resolveActiveAccount(session.user.id);
  if (!ctx) redirect('/dashboard?setup=account');
  return ctx;
}

export async function createAccountAction(
  _prev: StoreFormState,
  formData: FormData,
): Promise<StoreFormState> {
  const session = await requireUser();

  const name = z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(80)
    .safeParse(formData.get('name'));
  if (!name.success) return fieldErrors(name.error);

  await createMerchantAccount(session.user.id, name.data);
  redirect('/dashboard');
}

export async function switchAccountAction(formData: FormData): Promise<void> {
  const session = await requireUser();
  const accountId = z.string().min(1).safeParse(formData.get('accountId'));
  if (!accountId.success) redirect('/dashboard');

  // Membership is verified before the cookie is written.
  await requireMembership(session.user.id, accountId.data);
  await setActiveAccountId(accountId.data);
  await setActiveStoreId(null);
  redirect('/dashboard');
}

export async function createStoreAction(
  _prev: StoreFormState,
  formData: FormData,
): Promise<StoreFormState> {
  const ctx = await requireAccountContext();

  const parsed = createStoreSchema.safeParse({
    name: formData.get('name'),
    slug: formData.get('slug'),
    currency: formData.get('currency') || 'USD',
  });
  if (!parsed.success) return fieldErrors(parsed.error);

  try {
    await createStore(ctx, parsed.data);
  } catch (error) {
    if (error instanceof Error && /duplicate|unique/i.test(error.message)) {
      return { message: 'That slug is already taken in this account.' };
    }
    throw error;
  }

  redirect('/dashboard');
}

export async function activateStoreAction(formData: FormData): Promise<void> {
  const ctx = await requireAccountContext();
  const storeId = z.string().min(1).safeParse(formData.get('storeId'));
  if (!storeId.success) redirect('/dashboard');

  const store = await getStore(ctx, storeId.data);
  if (!store) redirect('/dashboard');

  await setActiveStoreId(store.id);
  redirect(`/dashboard/stores/${store.id}`);
}

export async function updateStoreAction(
  _prev: StoreFormState,
  formData: FormData,
): Promise<StoreFormState> {
  const ctx = await requireAccountContext();
  const storeId = z.string().min(1).safeParse(formData.get('storeId'));
  if (!storeId.success) return { message: 'Missing store.' };

  const parsed = updateStoreSchema.safeParse({
    name: formData.get('name'),
    slug: formData.get('slug'),
    logoUrl: formData.get('logoUrl') ?? '',
    colorPrimary: formData.get('colorPrimary'),
    colorAccent: formData.get('colorAccent'),
  });
  if (!parsed.success) return fieldErrors(parsed.error);

  try {
    await updateStore(ctx, storeId.data, parsed.data);
  } catch (error) {
    if (error instanceof NotFoundError) return { message: 'Store not found.' };
    if (error instanceof Error && /duplicate|unique/i.test(error.message)) {
      return { message: 'That slug is already taken in this account.' };
    }
    throw error;
  }

  // Re-render with fresh data so the form and heading show saved values.
  revalidatePath('/dashboard');
  revalidatePath(`/dashboard/stores/${storeId.data}`);
  return { success: true };
}
