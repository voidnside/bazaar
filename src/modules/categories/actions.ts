'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireUser } from '@/modules/identity/session';
import { resolveActiveAccount } from '@/modules/merchant-accounts/active-account';
import { resolveActiveStore } from '@/modules/stores/active-store';
import { slugSchema } from '@/modules/stores/validation';
import { ConflictError, NotFoundError } from '@/modules/catalog/errors';
import {
  createCategory,
  deleteCategory,
  renameCategory,
} from './service';

export type CategoryFormState = {
  errors?: { name?: string[]; slug?: string[]; form?: string[] };
  message?: string;
  success?: boolean;
} | null;

async function requireStoreContext() {
  const session = await requireUser();
  const ctx = await resolveActiveAccount(session.user.id);
  if (!ctx) redirect('/dashboard?setup=account');

  const store = await resolveActiveStore(ctx);
  if (!store) redirect('/dashboard?setup=store');

  return { ctx, store };
}

function stateFromError(error: unknown): CategoryFormState {
  if (error instanceof ConflictError || error instanceof NotFoundError) {
    return { message: error.message };
  }
  throw error;
}

export async function createCategoryAction(
  _prev: CategoryFormState,
  formData: FormData,
): Promise<CategoryFormState> {
  const { ctx, store } = await requireStoreContext();

  const parsed = z
    .object({
      name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60),
      slug: slugSchema,
      parentId: z.string().optional(),
    })
    .safeParse({
      name: formData.get('name'),
      slug: formData.get('slug'),
      parentId: formData.get('parentId') || undefined,
    });

  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? 'form');
      (fieldErrors[key] ??= []).push(issue.message);
    }
    return { errors: fieldErrors };
  }

  try {
    await createCategory(ctx, store.id, {
      name: parsed.data.name,
      slug: parsed.data.slug,
      parentId: parsed.data.parentId ?? null,
    });
  } catch (error) {
    return stateFromError(error);
  }

  revalidatePath('/dashboard/categories');
  revalidatePath(`/stores/${store.slug}`);
  return { success: true };
}

export async function renameCategoryAction(
  _prev: CategoryFormState,
  formData: FormData,
): Promise<CategoryFormState> {
  const { ctx, store } = await requireStoreContext();

  const categoryId = z.string().min(1).safeParse(formData.get('categoryId'));
  const name = z
    .string()
    .trim()
    .min(2)
    .max(60)
    .safeParse(formData.get('name'));
  if (!categoryId.success || !name.success) {
    return { errors: { name: ['Name must be at least 2 characters'] } };
  }

  try {
    await renameCategory(ctx, store.id, categoryId.data, name.data);
  } catch (error) {
    return stateFromError(error);
  }

  revalidatePath('/dashboard/categories');
  revalidatePath(`/stores/${store.slug}`);
  return { success: true };
}

export async function deleteCategoryAction(
  _prev: CategoryFormState,
  formData: FormData,
): Promise<CategoryFormState> {
  const { ctx, store } = await requireStoreContext();

  const categoryId = z.string().min(1).safeParse(formData.get('categoryId'));
  if (!categoryId.success) return { message: 'Missing category' };

  try {
    await deleteCategory(ctx, store.id, categoryId.data);
  } catch (error) {
    return stateFromError(error);
  }

  revalidatePath('/dashboard/categories');
  revalidatePath(`/stores/${store.slug}`);
  return { success: true };
}
