import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { storeSettings } from '@/db/schema';
import {
  NotFoundError,
  requireMembership,
} from '@/modules/merchant-accounts/service';
import {
  createStore,
  getStoreSettings,
  listStores,
  updateStore,
} from '@/modules/stores/service';
import {
  createStoreSchema,
  slugSchema,
  updateStoreSchema,
} from '@/modules/stores/validation';
import { makeAccount, makeStore, makeUser } from './fixtures';

describe('stores', () => {
  it('creates a store with default settings under the caller’s account', async () => {
    const user = await makeUser();
    const account = await makeAccount(user.id);
    const ctx = await requireMembership(user.id, account.id);

    const created = await createStore(ctx, {
      name: 'Northwind Apparel',
      slug: 'northwind-apparel',
      currency: 'USD',
    });

    expect(created.accountId).toBe(account.id);
    expect(created.slug).toBe('northwind-apparel');

    const settings = await getStoreSettings(created.id);
    expect(settings).not.toBeNull();
    expect(settings?.colorPrimary).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('supports multiple stores under one account', async () => {
    const user = await makeUser();
    const account = await makeAccount(user.id);
    const ctx = await requireMembership(user.id, account.id);

    await createStore(ctx, { name: 'Store A', slug: 'store-alpha', currency: 'USD' });
    await createStore(ctx, { name: 'Store B', slug: 'store-beta', currency: 'USD' });

    const stores = await listStores(ctx);
    expect(stores.map((s) => s.slug).sort()).toEqual([
      'store-alpha',
      'store-beta',
    ]);
  });

  it('rejects duplicate slugs', async () => {
    const user = await makeUser();
    const account = await makeAccount(user.id);
    const ctx = await requireMembership(user.id, account.id);

    await createStore(ctx, { name: 'First', slug: 'duplicate-slug', currency: 'USD' });
    await expect(
      createStore(ctx, { name: 'Second', slug: 'duplicate-slug', currency: 'USD' }),
    ).rejects.toThrow(/duplicate|unique/i);
  });

  it('updates store identity and settings together', async () => {
    const user = await makeUser();
    const account = await makeAccount(user.id);
    const ctx = await requireMembership(user.id, account.id);
    const target = await makeStore(account.id, 'before-slug');

    const updated = await updateStore(ctx, target.id, {
      name: 'Renamed Store',
      slug: 'after-slug',
      logoUrl: 'https://example.com/logo.png',
      colorPrimary: '#123456',
      colorAccent: '#abcdef',
      shippingAmount: 499, // minor units
    });

    expect(updated.name).toBe('Renamed Store');
    expect(updated.slug).toBe('after-slug');

    const settings = await getStoreSettings(target.id);
    expect(settings?.logoUrl).toBe('https://example.com/logo.png');
    expect(settings?.colorPrimary).toBe('#123456');
    expect(settings?.colorAccent).toBe('#abcdef');
    expect(settings?.shippingAmount).toBe(499);
  });

  it('rejects invalid shipping amounts at the schema level', () => {
    expect(
      updateStoreSchema.safeParse({
        name: 'Store',
        slug: 'ok-slug',
        colorPrimary: '#000000',
        colorAccent: '#000000',
        shippingAmount: 'free',
      }).success,
    ).toBe(false);
    expect(
      updateStoreSchema.safeParse({
        name: 'Store',
        slug: 'ok-slug',
        colorPrimary: '#000000',
        colorAccent: '#000000',
        shippingAmount: '4.99',
      }).success,
    ).toBe(true);
  });

  it('cannot update a store outside the caller’s account', async () => {
    const alice = await makeUser();
    const bob = await makeUser();
    const aliceAccount = await makeAccount(alice.id);
    const bobAccount = await makeAccount(bob.id);
    const aliceStore = await makeStore(aliceAccount.id);
    const bobCtx = await requireMembership(bob.id, bobAccount.id);

    await expect(
      updateStore(bobCtx, aliceStore.id, {
        name: 'Nope',
        slug: 'nope-slug',
        colorPrimary: '#000000',
        colorAccent: '#000000',
      }),
    ).rejects.toBeInstanceOf(NotFoundError);

    const [settings] = await db
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.storeId, aliceStore.id));
    expect(settings?.colorPrimary).not.toBe('#000000');
  });
});

describe('slug validation', () => {
  it('accepts reasonable slugs', () => {
    expect(slugSchema.parse('northwind-apparel')).toBe('northwind-apparel');
    expect(slugSchema.parse('Store-Name-2')).toBe('store-name-2');
  });

  it('rejects invalid or reserved slugs', () => {
    expect(slugSchema.safeParse('ab').success).toBe(false);
    expect(slugSchema.safeParse('has spaces').success).toBe(false);
    expect(slugSchema.safeParse('-leading').success).toBe(false);
    expect(slugSchema.safeParse('dashboard').success).toBe(false);
    expect(slugSchema.safeParse('UPPER').success).toBe(true); // lowercased
  });

  it('rejects incomplete store input', () => {
    expect(
      createStoreSchema.safeParse({ name: 'A', slug: 'valid-slug', currency: 'USD' })
        .success,
    ).toBe(false);
    expect(
      createStoreSchema.safeParse({ name: 'Store', slug: 'ok-slug' }).success,
    ).toBe(false); // currency is fixed at creation and required
    expect(
      createStoreSchema.safeParse({
        name: 'Store',
        slug: 'ok-slug',
        currency: 'USD',
      }).success,
    ).toBe(true);
  });
});
