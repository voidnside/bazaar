import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { mediaAsset, productImage, variant } from '@/db/schema';
import { NotFoundError, ValidationError } from '@/modules/catalog/errors';
import {
  canAccessAsset,
  getAssetForRead,
  removeProductImage,
  uploadProductImage,
  uploadVariantFile,
} from '@/modules/media/service';
import { LocalDiskStorage, type StoredFile } from '@/modules/media/storage';
import { createProductType } from '@/modules/catalog/type-service';
import { createProduct } from '@/modules/catalog/product-service';
import { setVariantAxes } from '@/modules/catalog/variant-service';
import { requireMembership } from '@/modules/merchant-accounts/service';
import { makeAccount, makeStore, makeUser } from './fixtures';

function fakeFile(
  name: string,
  type: string,
  content: string,
): StoredFile & { size: number } {
  const buffer = Buffer.from(content);
  return {
    name,
    type,
    size: buffer.byteLength,
    arrayBuffer: async () =>
      buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
  };
}

async function setup() {
  const user = await makeUser();
  const account = await makeAccount(user.id);
  const store = await makeStore(account.id);
  const ctx = await requireMembership(user.id, account.id);
  const type = await createProductType(ctx, store.id, 'Digital');
  const product = await createProduct(ctx, store.id, {
    productTypeId: type.id,
    name: 'Album',
    slug: 'album',
    values: {},
  });
  return { ctx, store, product };
}

describe('local-disk storage adapter', () => {
  it('puts, reads, and removes objects', async () => {
    const storage = new LocalDiskStorage(`/tmp/opencode/ecom-storage-test`);
    const file = fakeFile('cover.png', 'image/png', 'png-bytes');

    const stored = await storage.put('store-1', 'public', file);
    expect(stored.key).toContain('public/store-1/');
    expect(stored.byteSize).toBe(9);

    const read = await storage.read(stored.key);
    expect(read.mimeType).toBe('image/png');
    expect(read.byteSize).toBe(9);
    await new Response(read.stream).arrayBuffer();

    await storage.remove(stored.key);
    await expect(storage.read(stored.key)).rejects.toThrow();
  });

  it('refuses non-image files for public visibility and traversal keys', async () => {
    const storage = new LocalDiskStorage(`/tmp/opencode/ecom-storage-test`);
    await expect(
      storage.put('store-1', 'public', fakeFile('evil.exe', 'application/x-msdownload', 'x')),
    ).rejects.toThrow(/images/i);

    await expect(storage.read('../../etc/passwd')).rejects.toThrow(
      /invalid storage key/i,
    );
  });
});

describe('media service', () => {
  it('uploads a product image and records the asset', async () => {
    const { ctx, store, product } = await setup();

    const asset = await uploadProductImage(
      ctx,
      store.id,
      product.id,
      fakeFile('cover.png', 'image/png', 'image-bytes'),
    );

    expect(asset.kind).toBe('image');
    expect(asset.storeId).toBe(store.id);

    const read = await getAssetForRead(asset.id);
    expect(read.storageKey).toBe(asset.storageKey);
  });

  it('rejects non-image uploads for products', async () => {
    const { ctx, store, product } = await setup();

    await expect(
      uploadProductImage(
        ctx,
        store.id,
        product.id,
        fakeFile('notes.txt', 'text/plain', 'hello'),
      ),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('stores digital files privately and denies foreign accounts', async () => {
    const { ctx, store, product } = await setup();
    await setVariantAxes(ctx, store.id, product.id, []);
    const [defaultVariant] = await db
      .select()
      .from(variant)
      .where(eq(variant.productId, product.id));

    const asset = await uploadVariantFile(
      ctx,
      store.id,
      defaultVariant!.id,
      fakeFile('album.zip', 'application/zip', 'zip-bytes'),
    );
    expect(asset.kind).toBe('digital_file');
    expect(asset.storageKey).toContain('private/');

    expect(await canAccessAsset(ctx, asset)).toBe(true);

    const otherUser = await makeUser();
    const otherAccount = await makeAccount(otherUser.id);
    const otherStore = await makeStore(otherAccount.id);
    const otherCtx = await requireMembership(otherUser.id, otherAccount.id);

    expect(await canAccessAsset(otherCtx, asset)).toBe(false);
    void otherStore;
  });

  it('refuses cross-store image uploads', async () => {
    const { store, product } = await setup();

    const otherUser = await makeUser();
    const otherAccount = await makeAccount(otherUser.id);
    const otherStore = await makeStore(otherAccount.id);
    const otherCtx = await requireMembership(otherUser.id, otherAccount.id);

    await expect(
      uploadProductImage(
        otherCtx,
        otherStore.id,
        product.id, // foreign product
        fakeFile('x.png', 'image/png', 'x'),
      ),
    ).rejects.toBeInstanceOf(NotFoundError);

    // Also denied when passing the victim's store ID with the attacker's ctx.
    await expect(
      uploadProductImage(
        otherCtx,
        store.id,
        product.id,
        fakeFile('x.png', 'image/png', 'x'),
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('removes images only within the owning store', async () => {
    const { ctx, store, product } = await setup();
    const asset = await uploadProductImage(
      ctx,
      store.id,
      product.id,
      fakeFile('a.png', 'image/png', 'a'),
    );

    const [image] = await db
      .select()
      .from(productImage)
      .where(eq(productImage.assetId, asset.id));

    const otherUser = await makeUser();
    const otherAccount = await makeAccount(otherUser.id);
    const otherStore = await makeStore(otherAccount.id);
    const otherCtx = await requireMembership(otherUser.id, otherAccount.id);

    await expect(
      removeProductImage(otherCtx, otherStore.id, image!.id),
    ).rejects.toBeInstanceOf(NotFoundError);

    await removeProductImage(ctx, store.id, image!.id);
    const remaining = await db
      .select()
      .from(mediaAsset)
      .where(eq(mediaAsset.id, asset.id));
    // Asset row remains (referenced by nothing now) — images link is gone;
    // cleanup of orphaned assets is a later concern.
    expect(remaining).toHaveLength(1);
  });
});
