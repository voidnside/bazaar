import * as z from 'zod';
import { SUPPORTED_CURRENCIES } from '@/modules/catalog/money';

/** Reserved top-level paths that a store slug may not shadow. */
const RESERVED_SLUGS = new Set([
  'api',
  'admin',
  'login',
  'logout',
  'signup',
  'dashboard',
  'store',
  'stores',
  'cart',
  'checkout',
  'settings',
  'assets',
  'static',
]);

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Slug must be at least 3 characters')
  .max(50, 'Slug must be at most 50 characters')
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'Slug may contain lowercase letters, numbers, and single hyphens',
  )
  .refine((value) => !RESERVED_SLUGS.has(value), 'This slug is reserved');

const hexColor = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex color like #2563eb');

export const createStoreSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  slug: slugSchema,
  // Fixed at creation and never changed (ADR 0013).
  currency: z.enum(SUPPORTED_CURRENCIES),
});

export const updateStoreSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  slug: slugSchema,
  logoUrl: z
    .string()
    .trim()
    .max(500)
    .refine(
      (value) =>
        value === '' ||
        value.startsWith('https://') ||
        value.startsWith('http://'),
      'Logo must be an http(s) URL',
    )
    .optional()
    .or(z.literal('')),
  colorPrimary: hexColor,
  colorAccent: hexColor,
});

export type CreateStoreInput = z.infer<typeof createStoreSchema>;
export type UpdateStoreInput = z.infer<typeof updateStoreSchema>;
