import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { variant } from '@/db/schema';
import {
  VariantCapExceededError,
} from '@/modules/catalog/errors';
import { requireCombinations } from '@/modules/catalog/combinations';
import {
  createProductType,
} from '@/modules/catalog/type-service';
import { createProduct } from '@/modules/catalog/product-service';
import {
  addVariant,
  setVariantAxes,
  updateVariant,
} from '@/modules/catalog/variant-service';
import { requireMembership } from '@/modules/merchant-accounts/service';
import { makeAccount, makeStore, makeUser } from './fixtures';

async function setup() {
  const user = await makeUser();
  const account = await makeAccount(user.id);
  const store = await makeStore(account.id);
  const ctx = await requireMembership(user.id, account.id);
  const type = await createProductType(ctx, store.id, 'Apparel');
  const product = await createProduct(ctx, store.id, {
    productTypeId: type.id,
    name: 'T-Shirt',
    slug: 't-shirt',
    values: {},
  });
  return { ctx, store, product };
}

async function variantsOf(productId: string) {
  return db.select().from(variant).where(eq(variant.productId, productId));
}

describe('combination generation (ADR 0015)', () => {
  it('computes the cross product with stable ordering', () => {
    const combinations = requireCombinations([
      { name: 'Size', values: ['S', 'M'] },
      { name: 'Color', values: ['Red', 'Blue'] },
    ]);
    expect(combinations).toHaveLength(4);
    expect(combinations[0]).toEqual({ Size: 'S', Color: 'Red' });
    expect(combinations[3]).toEqual({ Size: 'M', Color: 'Blue' });
  });

  it('returns the default combination when there are no axes', () => {
    expect(requireCombinations([])).toEqual([{}]);
  });

  it('throws when the cap is exceeded', () => {
    expect(() =>
      requireCombinations([
        { name: 'A', values: Array.from({ length: 15 }, (_, i) => `a${i}`) },
        { name: 'B', values: Array.from({ length: 15 }, (_, i) => `b${i}`) },
      ]),
    ).toThrow(VariantCapExceededError);
  });
});

describe('variant axes on a product', () => {
  it('generates combinations and retires the default variant', async () => {
    const { ctx, store, product } = await setup();

    const generated = await setVariantAxes(ctx, store.id, product.id, [
      { name: 'Size', values: ['S', 'M'] },
      { name: 'Color', values: ['Red', 'Blue'] },
    ]);

    expect(generated).toHaveLength(5); // 4 combos + retired default
    const active = generated.filter((v) => v.active);
    expect(active).toHaveLength(4);
    expect(active.every((v) => Object.keys(v.combination).length === 2)).toBe(true);

    // Auto SKUs are unique per store.
    const skus = generated.map((v) => v.sku);
    expect(new Set(skus).size).toBe(skus.length);
  });

  it('deactivates stale combinations without deleting rows', async () => {
    const { ctx, store, product } = await setup();

    await setVariantAxes(ctx, store.id, product.id, [
      { name: 'Size', values: ['S', 'M', 'L'] },
    ]);
    const before = await variantsOf(product.id);
    expect(before).toHaveLength(4); // 3 + default

    // Remove "L" from the axis.
    await setVariantAxes(ctx, store.id, product.id, [
      { name: 'Size', values: ['S', 'M'] },
    ]);
    const after = await variantsOf(product.id);

    // Rows are preserved, only their active flag changes.
    expect(after).toHaveLength(4);
    const retired = after.find((v) => v.combination.Size === 'L');
    expect(retired).toBeDefined();
    expect(retired?.active).toBe(false);
    expect(after.filter((v) => v.active)).toHaveLength(2);
  });

  it('reactivates the default variant when axes are cleared', async () => {
    const { ctx, store, product } = await setup();

    await setVariantAxes(ctx, store.id, product.id, [
      { name: 'Size', values: ['S'] },
    ]);
    await setVariantAxes(ctx, store.id, product.id, []);

    const variants = await variantsOf(product.id);
    const active = variants.filter((v) => v.active);
    expect(active).toHaveLength(1);
    expect(active[0]?.combination).toEqual({});
  });

  it('rejects combinations beyond the cap', async () => {
    const { ctx, store, product } = await setup();

    await expect(
      setVariantAxes(ctx, store.id, product.id, [
        { name: 'A', values: Array.from({ length: 15 }, (_, i) => `a${i}`) },
        { name: 'B', values: Array.from({ length: 15 }, (_, i) => `b${i}`) },
      ]),
    ).rejects.toBeInstanceOf(VariantCapExceededError);
  });

  it('keeps manual outlier combinations across regeneration', async () => {
    const { ctx, store, product } = await setup();

    await setVariantAxes(ctx, store.id, product.id, [
      { name: 'Size', values: ['S', 'M'] },
    ]);

    const manual = await addVariant(ctx, store.id, product.id, {
      combination: { Size: 'XXL' },
      sku: 't-shirt-xxl',
      priceAmount: 2500,
      fulfillmentMode: 'physical',
      stock: 5,
    });
    expect(manual.active).toBe(true);

    // Regenerating the same axes must not disturb the manual row.
    const regenerated = await setVariantAxes(ctx, store.id, product.id, [
      { name: 'Size', values: ['S', 'M'] },
    ]);
    const found = regenerated.find((v) => v.id === manual.id);
    expect(found).toBeDefined();
    expect(found?.active).toBe(true);
    expect(found?.priceAmount).toBe(2500);
  });
});

describe('variant updates', () => {
  it('updates price, stock, SKU, and active state', async () => {
    const { ctx, store, product } = await setup();

    const [created] = await variantsOf(product.id);

    const updated = await updateVariant(ctx, store.id, created!.id, {
      sku: 'custom-sku',
      priceAmount: 1999,
      stock: 12,
      active: false,
    });

    expect(updated.sku).toBe('custom-sku');
    expect(updated.priceAmount).toBe(1999);
    expect(updated.stock).toBe(12);
    expect(updated.active).toBe(false);
  });

  it('rejects negative price and stock', async () => {
    const { ctx, store, product } = await setup();
    const [created] = await variantsOf(product.id);

    await expect(
      updateVariant(ctx, store.id, created!.id, { priceAmount: -1 }),
    ).rejects.toThrow(/negative/i);
    await expect(
      updateVariant(ctx, store.id, created!.id, { stock: -1 }),
    ).rejects.toThrow(/negative/i);
  });

  it('rejects duplicate SKUs within a store', async () => {
    const { ctx, store, product } = await setup();

    await addVariant(ctx, store.id, product.id, {
      combination: { Size: 'XL' },
      sku: 'duplicate-sku',
      priceAmount: 100,
      fulfillmentMode: 'physical',
    });

    await expect(
      addVariant(ctx, store.id, product.id, {
        combination: { Size: 'XXL' },
        sku: 'duplicate-sku',
        priceAmount: 100,
        fulfillmentMode: 'physical',
      }),
    ).rejects.toMatchObject({ name: 'ConflictError' });
  });

  it('scopes variant updates to the caller’s store', async () => {
    const { store, product } = await setup();
    const [target] = await variantsOf(product.id);

    const otherUser = await makeUser();
    const otherAccount = await makeAccount(otherUser.id);
    const otherStore = await makeStore(otherAccount.id);
    const otherCtx = await requireMembership(otherUser.id, otherAccount.id);

    await expect(
      updateVariant(otherCtx, otherStore.id, target!.id, {
        priceAmount: 1,
      }),
    ).rejects.toMatchObject({ name: 'NotFoundError' });

    // Original untouched.
    const [unchanged] = await variantsOf(product.id);
    expect(unchanged?.priceAmount).toBe(0);
    expect(store.id).toBeTruthy();
  });
});
