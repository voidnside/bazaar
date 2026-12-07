import { and, asc, eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { category, product } from '@/db/schema';
import type { MembershipContext } from '@/modules/merchant-accounts/service';
import { requireStore } from '@/modules/stores/service';
import {
  ConflictError,
  NotFoundError,
  isUniqueViolation,
} from '@/modules/catalog/errors';

/** Nested category management for the merchant dashboard (ADR 0022). */

async function requireCategory(
  ctx: MembershipContext,
  storeId: string,
  categoryId: string,
) {
  const [row] = await db
    .select()
    .from(category)
    .where(and(eq(category.id, categoryId), eq(category.storeId, storeId)))
    .limit(1);
  if (!row) throw new NotFoundError('Category not found');
  return row;
}

export async function listCategories(ctx: MembershipContext, storeId: string) {
  await requireStore(ctx, storeId);
  return db
    .select()
    .from(category)
    .where(eq(category.storeId, storeId))
    .orderBy(asc(category.position), asc(category.name));
}

export async function createCategory(
  ctx: MembershipContext,
  storeId: string,
  input: { name: string; slug: string; parentId: string | null },
) {
  await requireStore(ctx, storeId);

  if (input.parentId) {
    await requireCategory(ctx, storeId, input.parentId);
  }

  const existing = await listCategories(ctx, storeId);

  try {
    const [created] = await db
      .insert(category)
      .values({
        id: crypto.randomUUID(),
        storeId,
        parentId: input.parentId,
        name: input.name.trim(),
        slug: input.slug,
        position: existing.length,
      })
      .returning();
    if (!created) throw new Error('Failed to create category');
    return created;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ConflictError('A category with that slug already exists');
    }
    throw error;
  }
}

export async function renameCategory(
  ctx: MembershipContext,
  storeId: string,
  categoryId: string,
  name: string,
) {
  await requireStore(ctx, storeId);
  await requireCategory(ctx, storeId, categoryId);

  const [updated] = await db
    .update(category)
    .set({ name: name.trim(), updatedAt: new Date() })
    .where(and(eq(category.id, categoryId), eq(category.storeId, storeId)))
    .returning();
  if (!updated) throw new NotFoundError('Category not found');
  return updated;
}

/**
 * Delete a category. Children must be handled first (the parent FK would
 * cascade); assigned products fall back to uncategorized.
 */
export async function deleteCategory(
  ctx: MembershipContext,
  storeId: string,
  categoryId: string,
) {
  await requireStore(ctx, storeId);
  await requireCategory(ctx, storeId, categoryId);

  const [child] = await db
    .select({ id: category.id })
    .from(category)
    .where(eq(category.parentId, categoryId))
    .limit(1);
  if (child) {
    throw new ConflictError('Move or delete subcategories first');
  }

  const [assigned] = await db
    .select({ id: product.id })
    .from(product)
    .where(eq(product.categoryId, categoryId))
    .limit(1);
  if (assigned) {
    throw new ConflictError(
      'Products are assigned to this category; move them first',
    );
  }

  await db
    .delete(category)
    .where(and(eq(category.id, categoryId), eq(category.storeId, storeId)));
  return true;
}

/** Validate that an optional category ID belongs to the store. */
export async function resolveCategoryId(
  ctx: MembershipContext,
  storeId: string,
  categoryId: string | null | undefined,
): Promise<string | null> {
  if (!categoryId) return null;
  await requireCategory(ctx, storeId, categoryId);
  return categoryId;
}
