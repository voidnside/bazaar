'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import {
  addToCart,
  cartCookieName,
  removeLine,
  setLineQuantity,
} from '@/modules/cart/service';
import { getStoreBySlug } from '@/modules/storefront/service';

export type CartFormState = {
  message?: string;
  error?: string;
  success?: boolean;
} | null;

const CART_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

async function readCartToken(storeId: string): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(cartCookieName(storeId))?.value ?? null;
}

async function writeCartToken(storeId: string, token: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(cartCookieName(storeId), token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: CART_MAX_AGE,
  });
}

export async function addToCartAction(
  _prev: CartFormState,
  formData: FormData,
): Promise<CartFormState> {
  const storeSlug = z.string().min(1).safeParse(formData.get('storeSlug'));
  const variantId = z.string().min(1).safeParse(formData.get('variantId'));
  const quantity = z.coerce.number().int().min(1).max(999).safeParse(
    formData.get('quantity') ?? 1,
  );

  if (!storeSlug.success || !variantId.success || !quantity.success) {
    return { error: 'Invalid request' };
  }

  const storeRow = await getStoreBySlug(storeSlug.data);
  if (!storeRow) return { error: 'Store not found' };

  const token = await readCartToken(storeRow.id);
  const result = await addToCart(
    storeRow.id,
    token,
    variantId.data,
    quantity.data,
  );

  await writeCartToken(storeRow.id, result.token);
  revalidatePath(`/stores/${storeRow.slug}/cart`);

  if (result.error) return { error: result.error };
  return { success: true, message: 'Added to cart' };
}

export async function updateCartLineAction(formData: FormData): Promise<void> {
  const storeSlug = z.string().min(1).safeParse(formData.get('storeSlug'));
  const lineId = z.string().min(1).safeParse(formData.get('lineId'));
  const quantity = z.coerce
    .number()
    .int()
    .min(0)
    .max(999)
    .safeParse(formData.get('quantity'));
  if (!storeSlug.success || !lineId.success || !quantity.success) return;

  const storeRow = await getStoreBySlug(storeSlug.data);
  if (!storeRow) return;

  const token = await readCartToken(storeRow.id);
  await setLineQuantity(storeRow.id, token, lineId.data, quantity.data);
  revalidatePath(`/stores/${storeRow.slug}/cart`);
}

export async function removeCartLineAction(formData: FormData): Promise<void> {
  const storeSlug = z.string().min(1).safeParse(formData.get('storeSlug'));
  const lineId = z.string().min(1).safeParse(formData.get('lineId'));
  if (!storeSlug.success || !lineId.success) return;

  const storeRow = await getStoreBySlug(storeSlug.data);
  if (!storeRow) return;

  const token = await readCartToken(storeRow.id);
  await removeLine(storeRow.id, token, lineId.data);
  revalidatePath(`/stores/${storeRow.slug}/cart`);
}
