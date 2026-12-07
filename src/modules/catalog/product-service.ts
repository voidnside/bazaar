import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/db/client';
import {
  mediaAsset,
  product,
  productImage,
  productType,
  variant,
  variantAxis,
  variantFile,
} from '@/db/schema';
import type { MembershipContext } from '@/modules/merchant-accounts/service';
import { requireStore } from '@/modules/stores/service';
import { resolveCategoryId } from '@/modules/categories/service';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
  isUniqueViolation,
} from './errors';
import { slugFragment } from './combinations';
import { listAttributes, requireProductType } from './type-service';
import {
  hasMissingRequiredValues,
  mergeWithArchivedValues,
  validateProductValues,
} from './validation';

export type CreateProductInput = {
  productTypeId: string;
  categoryId?: string | null;
  name: string;
  slug: string;
  description?: string | null;
  values: Record<string, unknown>;
  publicationState?: 'draft' | 'published';
};

export type UpdateProductInput = {
  name: string;
  slug: string;
  description?: string | null;
  categoryId?: string | null;
  values: Record<string, unknown>;
};

async function requireProductRow(
  ctx: MembershipContext,
  storeId: string,
  productId: string,
) {
  const [row] = await db
    .select()
    .from(product)
    .where(
      and(eq(product.id, productId), eq(product.storeId, storeId)),
    )
    .limit(1);
  if (!row) throw new NotFoundError('Product not found');
  return row;
}

/**
 * Create a product with validated custom values and its default variant.
 * A non-variable product is one default variant (ADR 0008); creating as
 * published enforces required attributes (ADR 0017 publish gate).
 */
export async function createProduct(
  ctx: MembershipContext,
  storeId: string,
  input: CreateProductInput,
) {
  await requireStore(ctx, storeId);
  await requireProductType(ctx, storeId, input.productTypeId);

  const categoryId = await resolveCategoryId(
    ctx,
    storeId,
    input.categoryId ?? null,
  );

  const defs = await listAttributes(input.productTypeId);
  const validation = validateProductValues(defs, input.values, {
    enforceRequired: input.publicationState === 'published',
  });
  if (!validation.ok) throw new ValidationError(validation.errors);

  try {
    return await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(product)
        .values({
          id: crypto.randomUUID(),
          storeId,
          productTypeId: input.productTypeId,
          categoryId,
          name: input.name.trim(),
          slug: input.slug,
          description: input.description?.trim() || null,
          publicationState: input.publicationState ?? 'draft',
          values: validation.values,
        })
        .returning();
      if (!created) throw new Error('Failed to create product');

      await tx.insert(variant).values({
        id: crypto.randomUUID(),
        productId: created.id,
        storeId,
        sku: `${slugFragment(input.slug)}-default`,
        combination: {},
        priceAmount: 0,
        fulfillmentMode: 'physical',
        stock: 0,
        active: true,
      });

      return created;
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ConflictError('A product with that slug already exists');
    }
    throw error;
  }
}

/**
 * Update identity and values. Value edits are validated for type correctness
 * but never blocked by a missing required attribute (ADR 0017: edits are
 * never blocked); the publish gate enforces required values.
 */
export async function updateProduct(
  ctx: MembershipContext,
  storeId: string,
  productId: string,
  input: UpdateProductInput,
) {
  await requireStore(ctx, storeId);
  const existing = await requireProductRow(ctx, storeId, productId);

  const categoryId = await resolveCategoryId(
    ctx,
    storeId,
    input.categoryId === undefined ? existing.categoryId : input.categoryId,
  );

  const defs = await listAttributes(existing.productTypeId);
  const validation = validateProductValues(defs, input.values, {
    enforceRequired: false,
  });
  if (!validation.ok) throw new ValidationError(validation.errors);

  const values = mergeWithArchivedValues(
    existing.values,
    validation.values,
    defs,
  );

  try {
    const [updated] = await db
      .update(product)
      .set({
        name: input.name.trim(),
        slug: input.slug,
        description: input.description?.trim() || null,
        categoryId,
        values,
        updatedAt: new Date(),
      })
      .where(and(eq(product.id, productId), eq(product.storeId, storeId)))
      .returning();

    if (!updated) throw new NotFoundError('Product not found');
    return updated;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ConflictError('A product with that slug already exists');
    }
    throw error;
  }
}

/** Publish transition: the required-value gate (ADR 0017). */
export async function publishProduct(
  ctx: MembershipContext,
  storeId: string,
  productId: string,
) {
  await requireStore(ctx, storeId);
  const existing = await requireProductRow(ctx, storeId, productId);

  const defs = await listAttributes(existing.productTypeId);
  const validation = validateProductValues(defs, existing.values, {
    enforceRequired: true,
  });
  if (!validation.ok) throw new ValidationError(validation.errors);

  const [updated] = await db
    .update(product)
    .set({ publicationState: 'published', updatedAt: new Date() })
    .where(and(eq(product.id, productId), eq(product.storeId, storeId)))
    .returning();

  if (!updated) throw new NotFoundError('Product not found');
  return updated;
}

export async function setPublicationState(
  ctx: MembershipContext,
  storeId: string,
  productId: string,
  state: 'draft' | 'published' | 'archived',
) {
  if (state === 'published') {
    return publishProduct(ctx, storeId, productId);
  }

  await requireStore(ctx, storeId);
  const [updated] = await db
    .update(product)
    .set({ publicationState: state, updatedAt: new Date() })
    .where(and(eq(product.id, productId), eq(product.storeId, storeId)))
    .returning();

  if (!updated) throw new NotFoundError('Product not found');
  return updated;
}

export async function listProducts(
  ctx: MembershipContext,
  storeId: string,
  options: { state?: string } = {},
) {
  await requireStore(ctx, storeId);

  const rows = await db
    .select({
      product,
      typeName: productType.name,
    })
    .from(product)
    .innerJoin(productType, eq(product.productTypeId, productType.id))
    .where(
      options.state
        ? and(eq(product.storeId, storeId), eq(product.publicationState, options.state))
        : eq(product.storeId, storeId),
    )
    .orderBy(desc(product.createdAt));

  // Grandfathered incompleteness indicator (ADR 0017).
  const defsByType = new Map<string, Awaited<ReturnType<typeof listAttributes>>>();
  const typeIds = [...new Set(rows.map((row) => row.product.productTypeId))];
  for (const typeId of typeIds) {
    defsByType.set(typeId, await listAttributes(typeId));
  }

  return rows.map((row) => ({
    ...row,
    incomplete: hasMissingRequiredValues(
      defsByType.get(row.product.productTypeId) ?? [],
      row.product.values,
    ),
  }));
}

export async function getProduct(
  ctx: MembershipContext,
  storeId: string,
  productId: string,
) {
  await requireStore(ctx, storeId);
  return requireProductRow(ctx, storeId, productId);
}

/** Everything the product editor needs, in one scoped load. */
export async function getProductDetail(
  ctx: MembershipContext,
  storeId: string,
  productId: string,
) {
  const row = await getProduct(ctx, storeId, productId);
  const type = await requireProductType(ctx, storeId, row.productTypeId);
  const defs = await listAttributes(row.productTypeId);

  const axes = await db
    .select()
    .from(variantAxis)
    .where(eq(variantAxis.productId, row.id))
    .orderBy(variantAxis.position);

  const variants = await db
    .select()
    .from(variant)
    .where(eq(variant.productId, row.id))
    .orderBy(variant.createdAt);

  const images = await db
    .select({ image: productImage, asset: mediaAsset })
    .from(productImage)
    .innerJoin(mediaAsset, eq(productImage.assetId, mediaAsset.id))
    .where(eq(productImage.productId, row.id))
    .orderBy(productImage.position);

  const files = await db
    .select({ file: variantFile, asset: mediaAsset, variantId: variant.id })
    .from(variantFile)
    .innerJoin(variant, eq(variantFile.variantId, variant.id))
    .innerJoin(mediaAsset, eq(variantFile.assetId, mediaAsset.id))
    .where(eq(variant.productId, row.id));

  return {
    product: row,
    type,
    defs,
    axes,
    variants,
    images,
    files: files.map((f) => ({
      variantId: f.variantId,
      asset: f.asset,
    })),
  };
}

/** Missing required attribute IDs for the incomplete badge. */
export function missingRequiredAttributeIds(
  defs: Awaited<ReturnType<typeof listAttributes>>,
  values: Record<string, unknown>,
): string[] {
  return defs
    .filter((def) => !def.archived && def.required)
    .filter((def) => {
      const value = values[def.id];
      return (
        value === undefined ||
        value === null ||
        value === '' ||
        (Array.isArray(value) && value.length === 0)
      );
    })
    .map((def) => def.id);
}
