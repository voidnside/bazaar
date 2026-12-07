'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { checkRateLimit } from '@/lib/rate-limit';
import {
  InsufficientStockError,
  PaymentNotConnectedError,
  createOrderFromCart,
  type ShippingInput,
} from '@/modules/orders/service';
import { ValidationError } from '@/modules/catalog/errors';
import { cartCookieName } from '@/modules/cart/service';
import { getStoreBySlug } from '@/modules/storefront/service';

export type CheckoutFormState = {
  errors?: Record<string, string[]>;
  message?: string;
} | null;

const shippingSchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(120),
  line1: z.string().trim().min(3, 'Address is required').max(200),
  line2: z.string().trim().max(200).optional(),
  city: z.string().trim().min(1, 'City is required').max(100),
  postalCode: z.string().trim().min(1, 'Postal code is required').max(20),
  country: z.string().trim().regex(/^[A-Za-z]{2}$/, 'Two-letter country code'),
});

export async function checkoutAction(
  _prev: CheckoutFormState,
  formData: FormData,
): Promise<CheckoutFormState> {
  const storeSlug = z.string().min(1).safeParse(formData.get('storeSlug'));
  if (!storeSlug.success) return { message: 'Invalid request' };

  const storeRow = await getStoreBySlug(storeSlug.data);
  if (!storeRow) return { message: 'Store not found' };

  // Pending orders decrement stock, so throttle checkout per client: a spam
  // run must not be able to lock a catalog's inventory.
  const headerStore = await headers();
  const ip =
    headerStore.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    headerStore.get('x-real-ip') ??
    'unknown';
  const limited = checkRateLimit('checkout', ip, {
    limit: 10,
    windowMs: 60_000,
  });
  if (!limited.allowed) {
    return {
      message: 'Too many checkout attempts. Please wait a minute and try again.',
    };
  }

  const buyerEmail = z
    .string()
    .trim()
    .email('Enter a valid email')
    .max(200)
    .safeParse(formData.get('buyerEmail'));
  if (!buyerEmail.success) {
    return {
      errors: { buyerEmail: buyerEmail.error.issues.map((i) => i.message) },
    };
  }

  let shipping: ShippingInput | null = null;
  if (formData.has('shippingName')) {
    const parsed = shippingSchema.safeParse({
      name: formData.get('shippingName'),
      line1: formData.get('shippingLine1'),
      line2: formData.get('shippingLine2') || undefined,
      city: formData.get('shippingCity'),
      postalCode: formData.get('shippingPostalCode'),
      country: formData.get('shippingCountry'),
    });
    if (!parsed.success) {
      const errors: Record<string, string[]> = {};
      for (const issue of parsed.error.issues) {
        (errors[String(issue.path[0])] ??= []).push(issue.message);
      }
      return { errors };
    }
    shipping = { ...parsed.data, country: parsed.data.country.toUpperCase() };
  }

  const cookieStore = await cookies();
  const cartToken =
    cookieStore.get(cartCookieName(storeRow.id))?.value ?? null;

  try {
    const result = await createOrderFromCart(storeSlug.data, cartToken, {
      buyerEmail: buyerEmail.data,
      shipping,
    });
    redirect(result.checkoutUrl);
  } catch (error) {
    if (error instanceof ValidationError) {
      return { errors: error.fieldErrors };
    }
    if (error instanceof PaymentNotConnectedError) {
      return { message: error.message };
    }
    if (error instanceof InsufficientStockError) {
      return { message: error.message };
    }
    throw error;
  }
}
