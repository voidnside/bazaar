import { and, eq } from 'drizzle-orm';
import { db } from '@/db/client';
import {
  mediaAsset,
  product,
  productImage,
  variant as variantTable,
  variantFile,
} from '@/db/schema';
import type { MembershipContext } from '@/modules/merchant-accounts/service';
import { requireStore } from '@/modules/stores/service';
import { NotFoundError, ValidationError } from '@/modules/catalog/errors';
import { getProduct } from '@/modules/catalog/product-service';
import { getStorage, type StoredFile } from './storage';

/** Size caps for the local-disk dev adapter. */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_FILE_BYTES = 200 * 1024 * 1024; // 200 MB

async function saveAsset(
  ctx: MembershipContext,
  storeId: string,
  kind: 'image' | 'digital_file',
  file: StoredFile,
) {
  await requireStore(ctx, storeId);

  if (kind === 'image') {
    if (!file.type.startsWith('image/')) {
      throw new ValidationError({ file: ['Images only'] });
    }
    if (file.size > MAX_IMAGE_BYTES) {
      throw new ValidationError({ file: ['Image must be 10 MB or smaller'] });
    }
  } else if (file.size > MAX_FILE_BYTES) {
    throw new ValidationError({ file: ['File must be 200 MB or smaller'] });
  }

  const visibility = kind === 'image' ? 'public' : 'private';
  const stored = await getStorage().put(storeId, visibility, file);

  const [asset] = await db
    .insert(mediaAsset)
    .values({
      id: crypto.randomUUID(),
      storeId,
      kind,
      storageKey: stored.key,
      mimeType: stored.mimeType,
      byteSize: stored.byteSize,
      originalName: file.name.slice(0, 200),
    })
    .returning();
  if (!asset) throw new Error('Failed to record asset');
  return asset;
}

export async function uploadProductImage(
  ctx: MembershipContext,
  storeId: string,
  productId: string,
  file: StoredFile,
) {
  // Scope check: the product must belong to the caller's store.
  await getProduct(ctx, storeId, productId);

  const asset = await saveAsset(ctx, storeId, 'image', file);

  const existing = await db
    .select({ position: productImage.position })
    .from(productImage)
    .where(eq(productImage.productId, productId));
  const nextPosition =
    existing.reduce((max, row) => Math.max(max, row.position), -1) + 1;

  await db.insert(productImage).values({
    id: crypto.randomUUID(),
    productId,
    assetId: asset.id,
    position: nextPosition,
  });

  return asset;
}

export async function removeProductImage(
  ctx: MembershipContext,
  storeId: string,
  imageId: string,
) {
  await requireStore(ctx, storeId);

  const [row] = await db
    .select({ image: productImage, productStoreId: product.storeId })
    .from(productImage)
    .innerJoin(product, eq(productImage.productId, product.id))
    .where(eq(productImage.id, imageId))
    .limit(1);

  if (!row || row.productStoreId !== storeId) {
    throw new NotFoundError('Image not found');
  }

  await db.delete(productImage).where(eq(productImage.id, imageId));
  return true;
}

export async function uploadVariantFile(
  ctx: MembershipContext,
  storeId: string,
  variantId: string,
  file: StoredFile,
) {
  const [row] = await db
    .select()
    .from(variantTable)
    .where(and(eq(variantTable.id, variantId), eq(variantTable.storeId, storeId)))
    .limit(1);
  if (!row) throw new NotFoundError('Variant not found');
  await getProduct(ctx, storeId, row.productId);

  const asset = await saveAsset(ctx, storeId, 'digital_file', file);

  await db
    .insert(variantFile)
    .values({ variantId, assetId: asset.id })
    .onConflictDoUpdate({
      target: variantFile.variantId,
      set: { assetId: asset.id },
    });

  return asset;
}

export async function getAssetForRead(assetId: string) {
  const [asset] = await db
    .select()
    .from(mediaAsset)
    .where(eq(mediaAsset.id, assetId))
    .limit(1);
  if (!asset) throw new NotFoundError('Asset not found');
  return asset;
}

/** True when the caller's account owns the asset's store. */
export async function canAccessAsset(
  ctx: MembershipContext,
  asset: typeof mediaAsset.$inferSelect,
): Promise<boolean> {
  try {
    await requireStore(ctx, asset.storeId);
    return true;
  } catch {
    return false;
  }
}
