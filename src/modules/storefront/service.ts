import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '@/db/client';
import {
  attributeDefinition,
  category,
  mediaAsset,
  product,
  productImage,
  productType,
  selectOption,
  store,
  storeSettings,
  variant,
} from '@/db/schema';
import type { AttributeDataType } from '@/modules/catalog/validation';

/**
 * Public storefront queries (Phase 3). Every read is scoped to one store and,
 * where public, to published products only.
 */

export type StorefrontStore = typeof store.$inferSelect & {
  settings: typeof storeSettings.$inferSelect | null;
};

export async function getStoreBySlug(
  slug: string,
): Promise<StorefrontStore | null> {
  const [row] = await db
    .select({ store, settings: storeSettings })
    .from(store)
    .leftJoin(storeSettings, eq(storeSettings.storeId, store.id))
    .where(eq(store.slug, slug))
    .limit(1);
  if (!row) return null;
  return { ...row.store, settings: row.settings };
}

// --- Filters -------------------------------------------------------------------

export type ParsedFilter = {
  attrId: string;
  dataType: AttributeDataType;
  /** scalar value or list for multi_select */
  value: string | string[];
};

export type FilterableDef = {
  id: string;
  key: string;
  label: string;
  dataType: string;
  filterable: boolean;
  archived: boolean;
  options?: { value: string; label: string; archived: boolean }[];
};

export type SearchParams = Record<string, string | string[] | undefined>;

/**
 * Build filters from query params. ONLY attributes explicitly configured as
 * filterable participate; unknown or non-filterable params are ignored
 * (MVP Phase 3 acceptance).
 */
export function parseFilters(
  defs: FilterableDef[],
  params: SearchParams,
): ParsedFilter[] {
  const filters: ParsedFilter[] = [];

  for (const def of defs) {
    if (!def.filterable || def.archived) continue;
    const raw = params[`f_${def.id}`];
    if (raw === undefined) continue;

    if (def.dataType === 'multi_select') {
      const values = (Array.isArray(raw) ? raw : [raw]).filter(Boolean);
      if (values.length > 0) {
        filters.push({ attrId: def.id, dataType: 'multi_select', value: values });
      }
      continue;
    }

    const value = Array.isArray(raw) ? raw[0] : raw;
    if (!value) continue;

    if (def.dataType === 'number' && !Number.isFinite(Number(value))) continue;
    if (def.dataType === 'boolean' && value !== 'true' && value !== 'false') {
      continue;
    }

    filters.push({
      attrId: def.id,
      dataType: def.dataType as AttributeDataType,
      value,
    });
  }

  return filters;
}

function filterCondition(filter: ParsedFilter) {
  if (filter.dataType === 'multi_select') {
    // "value contains all selected entries"
    return sql`"product"."values" -> ${filter.attrId} @> ${JSON.stringify(
      filter.value,
    )}::jsonb`;
  }
  return sql`"product"."values" -> ${filter.attrId} = ${JSON.stringify(
    filter.value,
  )}::jsonb`;
}

// --- Products -------------------------------------------------------------------

export type StorefrontProductCard = {
  product: typeof product.$inferSelect;
  imageAssetId: string | null;
  minPriceAmount: number | null;
  currency: string;
};

/**
 * Published products of one store, optionally narrowed by category
 * (descendant ids precomputed by the caller) and attribute filters.
 */
export async function listPublishedProducts(
  storeRow: StorefrontStore,
  options: { categoryIds?: string[]; filters?: ParsedFilter[] } = {},
): Promise<StorefrontProductCard[]> {
  const conditions = [
    eq(product.storeId, storeRow.id),
    eq(product.publicationState, 'published'),
  ];

  if (options.categoryIds) {
    if (options.categoryIds.length === 0) return [];
    conditions.push(inArray(product.categoryId, options.categoryIds));
  }

  for (const filter of options.filters ?? []) {
    conditions.push(filterCondition(filter));
  }

  const rows = await db
    .select({ product })
    .from(product)
    .where(and(...conditions));

  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.product.id);

  const [imageRows, variantRows] = await Promise.all([
    db
      .select({ productId: productImage.productId, assetId: mediaAsset.id })
      .from(productImage)
      .innerJoin(mediaAsset, eq(productImage.assetId, mediaAsset.id))
      .where(inArray(productImage.productId, ids))
      .orderBy(productImage.position),
    db
      .select({ productId: variant.productId, price: variant.priceAmount })
      .from(variant)
      .where(
        and(inArray(variant.productId, ids), eq(variant.active, true)),
      ),
  ]);

  const firstImage = new Map<string, string>();
  for (const row of imageRows) {
    if (!firstImage.has(row.productId)) firstImage.set(row.productId, row.assetId);
  }
  const minPrice = new Map<string, number>();
  for (const row of variantRows) {
    const current = minPrice.get(row.productId);
    if (current === undefined || row.price < current) {
      minPrice.set(row.productId, row.price);
    }
  }

  return rows.map((row) => ({
    product: row.product,
    imageAssetId: firstImage.get(row.product.id) ?? null,
    minPriceAmount: minPrice.get(row.product.id) ?? null,
    currency: storeRow.currency,
  }));
}

export type StorefrontProductDetail = {
  product: typeof product.$inferSelect;
  images: (typeof mediaAsset.$inferSelect)[];
  variants: (typeof variant.$inferSelect)[];
  typeName: string;
  categoryName: string | null;
};

/** A published product by slug, or null (never leaks other states/stores). */
export async function getPublishedProduct(
  storeId: string,
  productSlug: string,
): Promise<StorefrontProductDetail | null> {
  const [row] = await db
    .select({
      product,
      typeName: productType.name,
      categoryName: category.name,
    })
    .from(product)
    .innerJoin(productType, eq(product.productTypeId, productType.id))
    .leftJoin(category, eq(product.categoryId, category.id))
    .where(
      and(
        eq(product.storeId, storeId),
        eq(product.slug, productSlug),
        eq(product.publicationState, 'published'),
      ),
    )
    .limit(1);

  if (!row) return null;

  const [images, variants] = await Promise.all([
    db
      .select({ asset: mediaAsset })
      .from(productImage)
      .innerJoin(mediaAsset, eq(productImage.assetId, mediaAsset.id))
      .where(eq(productImage.productId, row.product.id))
      .orderBy(productImage.position),
    db
      .select()
      .from(variant)
      .where(
        and(eq(variant.productId, row.product.id), eq(variant.active, true)),
      )
      .orderBy(variant.createdAt),
  ]);

  return {
    product: row.product,
    images: images.map((image) => image.asset),
    variants,
    typeName: row.typeName,
    categoryName: row.categoryName,
  };
}

// --- Categories -------------------------------------------------------------------

export async function listStoreCategories(storeId: string) {
  return db
    .select()
    .from(category)
    .where(eq(category.storeId, storeId))
    .orderBy(asc(category.position), asc(category.name));
}

/** The category plus every descendant, breadth-first (bounded depth). */
export async function categoryWithDescendants(
  storeId: string,
  categoryId: string,
): Promise<{ root: typeof category.$inferSelect | null; ids: string[] }> {
  const all = await listStoreCategories(storeId);
  const byId = new Map(all.map((entry) => [entry.id, entry]));
  const root = byId.get(categoryId) ?? null;
  if (!root) return { root: null, ids: [] };

  const ids: string[] = [];
  const queue = [categoryId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    ids.push(current);
    for (const entry of all) {
      if (entry.parentId === current) queue.push(entry.id);
    }
  }
  return { root, ids };
}

/**
 * Attributes of this store explicitly configured as filterable — the only
 * ones storefront filters may use (MVP Phase 3 acceptance).
 */
export async function listFilterableDefs(
  storeId: string,
): Promise<FilterableDef[]> {
  const rows = await db
    .select({ def: attributeDefinition })
    .from(attributeDefinition)
    .innerJoin(productType, eq(attributeDefinition.productTypeId, productType.id))
    .where(
      and(
        eq(productType.storeId, storeId),
        eq(attributeDefinition.filterable, true),
        eq(attributeDefinition.archived, false),
      ),
    )
    .orderBy(asc(attributeDefinition.position));

  const defs = rows.map((row) => ({
    ...row.def,
    options: [] as { value: string; label: string; archived: boolean }[],
  }));

  const selectIds = defs
    .filter((def) => def.dataType === 'select' || def.dataType === 'multi_select')
    .map((def) => def.id);

  if (selectIds.length > 0) {
    const optionRows = await db
      .select()
      .from(selectOption)
      .where(inArray(selectOption.attributeId, selectIds));
    for (const def of defs) {
      def.options = optionRows
        .filter((option) => option.attributeId === def.id && !option.archived)
        .map((option) => ({
          value: option.value,
          label: option.label,
          archived: option.archived,
        }));
    }
  }

  return defs;
}
