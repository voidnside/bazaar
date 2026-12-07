import { and, eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { product, variant, variantAxis } from '@/db/schema';
import type { MembershipContext } from '@/modules/merchant-accounts/service';
import { requireStore } from '@/modules/stores/service';
import {
  ConflictError,
  NotFoundError,
  isUniqueViolation,
} from './errors';
import {
  combinationKey,
  requireCombinations,
  slugFragment,
  type AxisInput,
  type Combination,
} from './combinations';

async function requireVariantScoped(
  ctx: MembershipContext,
  storeId: string,
  variantId: string,
) {
  const [row] = await db
    .select({ variant, product })
    .from(variant)
    .innerJoin(product, eq(variant.productId, product.id))
    .where(and(eq(variant.id, variantId), eq(variant.storeId, storeId)))
    .limit(1);
  if (!row) throw new NotFoundError('Variant not found');
  return row;
}

async function existingSkus(storeId: string): Promise<Set<string>> {
  const rows = await db
    .select({ sku: variant.sku })
    .from(variant)
    .where(eq(variant.storeId, storeId));
  return new Set(rows.map((row) => row.sku));
}

function autoSku(productSlug: string, combination: Combination): string {
  const parts = Object.values(combination).map(slugFragment).filter(Boolean);
  const base = [slugFragment(productSlug), ...parts].join('-') || 'variant';
  return base.slice(0, 60);
}

async function uniqueSku(
  storeId: string,
  productSlug: string,
  combination: Combination,
  taken: Set<string>,
): Promise<string> {
  let sku = autoSku(productSlug, combination);
  let suffix = 2;
  while (taken.has(sku)) {
    sku = `${autoSku(productSlug, combination).slice(0, 55)}-${suffix++}`;
  }
  taken.add(sku);
  return sku;
}

/**
 * Replace the product's axes and regenerate combinations (ADR 0015):
 * - combinations within the cap are created (already-present ones keep their
 *   SKU/price/stock and their disabled state);
 * - combinations that no longer exist are deactivated, never deleted;
 * - a product with axes has no active default variant; without axes the
 *   single default variant is active.
 */
export async function setVariantAxes(
  ctx: MembershipContext,
  storeId: string,
  productId: string,
  axes: AxisInput[],
) {
  await requireStore(ctx, storeId);

  const [productRow] = await db
    .select()
    .from(product)
    .where(and(eq(product.id, productId), eq(product.storeId, storeId)))
    .limit(1);
  if (!productRow) throw new NotFoundError('Product not found');

  const combinations = requireCombinations(axes); // throws VariantCapExceededError
  const cleanedAxes = axes
    .filter((axis) => axis.name.trim() && axis.values.length > 0)
    .map((axis) => ({
      name: axis.name.trim(),
      values: [...new Set(axis.values.map((value) => value.trim()).filter(Boolean))],
    }));

  const existingVariants = await db
    .select()
    .from(variant)
    .where(eq(variant.productId, productId));
  const byKey = new Map(existingVariants.map((v) => [combinationKey(v.combination), v]));
  const taken = await existingSkus(storeId);

  try {
    return await db.transaction(async (tx) => {
      // Axes are regenerated wholesale; variants carry the history.
      await tx.delete(variantAxis).where(eq(variantAxis.productId, productId));
      if (cleanedAxes.length > 0) {
        await tx.insert(variantAxis).values(
          cleanedAxes.map((axis, index) => ({
            id: crypto.randomUUID(),
            productId,
            name: axis.name,
            values: axis.values,
            position: index,
          })),
        );
      }

      const generatedKeys = new Set(combinations.map(combinationKey));

      // Create missing combinations; keep existing rows untouched.
      for (const combination of combinations) {
        const key = combinationKey(combination);
        if (byKey.has(key)) continue;
        await tx.insert(variant).values({
          id: crypto.randomUUID(),
          productId,
          storeId,
          sku: await uniqueSku(storeId, productRow.slug, combination, taken),
          combination,
          priceAmount: 0,
          fulfillmentMode: 'physical',
          stock: 0,
          active: true,
        });
      }

      // Deactivate stale generated combinations (never delete: order history,
      // D-015). Manual outlier rows are never touched by regeneration.
      for (const existing of existingVariants) {
        if (existing.source === 'manual') continue;
        const key = combinationKey(existing.combination);
        if (generatedKeys.has(key)) continue;
        await tx
          .update(variant)
          .set({ active: false, updatedAt: new Date() })
          .where(eq(variant.id, existing.id));
      }

      // Default variant is active only when the product has no axes.
      const hasAxes = cleanedAxes.length > 0;
      const defaultVariant = byKey.get(combinationKey({}));
      if (hasAxes) {
        if (defaultVariant?.active) {
          await tx
            .update(variant)
            .set({ active: false, updatedAt: new Date() })
            .where(eq(variant.id, defaultVariant.id));
        }
      } else if (defaultVariant) {
        await tx
          .update(variant)
          .set({ active: true, updatedAt: new Date() })
          .where(eq(variant.id, defaultVariant.id));
      } else {
        await tx.insert(variant).values({
          id: crypto.randomUUID(),
          productId,
          storeId,
          sku: await uniqueSku(storeId, productRow.slug, {}, taken),
          combination: {},
          priceAmount: 0,
          fulfillmentMode: 'physical',
          stock: 0,
          active: true,
        });
      }

      return tx.select().from(variant).where(eq(variant.productId, productId));
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ConflictError('Variant SKU already exists in this store');
    }
    throw error;
  }
}

export type UpdateVariantInput = {
  sku?: string;
  priceAmount?: number;
  stock?: number | null;
  fulfillmentMode?: 'physical' | 'digital';
  active?: boolean;
};

export async function updateVariant(
  ctx: MembershipContext,
  storeId: string,
  variantId: string,
  input: UpdateVariantInput,
) {
  await requireStore(ctx, storeId);
  await requireVariantScoped(ctx, storeId, variantId);

  if (input.priceAmount !== undefined && input.priceAmount < 0) {
    throw new Error('Price cannot be negative');
  }
  if (input.stock !== undefined && input.stock !== null && input.stock < 0) {
    throw new Error('Stock cannot be negative');
  }

  try {
    const [updated] = await db
      .update(variant)
      .set({
        ...(input.sku !== undefined ? { sku: input.sku } : {}),
        ...(input.priceAmount !== undefined
          ? { priceAmount: input.priceAmount }
          : {}),
        ...(input.stock !== undefined ? { stock: input.stock } : {}),
        ...(input.fulfillmentMode !== undefined
          ? { fulfillmentMode: input.fulfillmentMode }
          : {}),
        ...(input.active !== undefined ? { active: input.active } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(variant.id, variantId), eq(variant.storeId, storeId)))
      .returning();

    if (!updated) throw new NotFoundError('Variant not found');
    return updated;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ConflictError('Variant SKU already exists in this store');
    }
    throw error;
  }
}

/** Manually add an outlier combination the axes did not generate (D-015). */
export async function addVariant(
  ctx: MembershipContext,
  storeId: string,
  productId: string,
  input: {
    combination: Record<string, string>;
    sku: string;
    priceAmount: number;
    fulfillmentMode: 'physical' | 'digital';
    stock?: number | null;
  },
) {
  await requireStore(ctx, storeId);

  const [productRow] = await db
    .select()
    .from(product)
    .where(and(eq(product.id, productId), eq(product.storeId, storeId)))
    .limit(1);
  if (!productRow) throw new NotFoundError('Product not found');

  try {
    const [created] = await db
      .insert(variant)
      .values({
        id: crypto.randomUUID(),
        productId,
        storeId,
        sku: input.sku,
        combination: input.combination,
        priceAmount: input.priceAmount,
        fulfillmentMode: input.fulfillmentMode,
        stock: input.fulfillmentMode === 'physical' ? (input.stock ?? 0) : null,
        active: true,
        source: 'manual',
      })
      .returning();
    if (!created) throw new Error('Failed to create variant');
    return created;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ConflictError('Variant SKU already exists in this store');
    }
    throw error;
  }
}
