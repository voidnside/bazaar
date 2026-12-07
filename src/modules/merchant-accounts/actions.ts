'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireUser } from '@/modules/identity/session';
import {
  resolveActiveAccount,
} from '@/modules/merchant-accounts/active-account';
import { renameAccount } from './service';

export type SettingsFormState = {
  errors?: { name?: string[]; currentPassword?: string[]; password?: string[] };
  message?: string;
  success?: boolean;
} | null;

export async function renameAccountAction(
  _prev: SettingsFormState,
  formData: FormData,
): Promise<SettingsFormState> {
  const session = await requireUser();
  const ctx = await resolveActiveAccount(session.user.id);
  if (!ctx) redirect('/dashboard?setup=account');

  const parsed = z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(80)
    .safeParse(formData.get('name'));
  if (!parsed.success) {
    return { errors: { name: ['Name must be 2–80 characters'] } };
  }

  await renameAccount(ctx, parsed.data);
  revalidatePath('/dashboard');
  revalidatePath('/dashboard/settings');
  return { success: true, message: 'Account renamed.' };
}
