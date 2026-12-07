import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { store, storeSettings } from '@/db/schema';
import {
  NotFoundError,
  listMerchantAccounts,
  requireMembership,
} from '@/modules/merchant-accounts/service';
import { getStore, listStores, updateStore } from '@/modules/stores/service';
import { makeAccount, makeStore, makeUser } from './fixtures';

describe('tenant isolation', () => {
  it('rejects membership for a user outside the merchant account', async () => {
    const alice = await makeUser();
    const mallory = await makeUser();
    const account = await makeAccount(alice.id);

    await expect(
      requireMembership(mallory.id, account.id),
    ).rejects.toBeInstanceOf(NotFoundError);

    // The legitimate owner still resolves.
    const ctx = await requireMembership(alice.id, account.id);
    expect(ctx.accountId).toBe(account.id);
    expect(ctx.role).toBe('owner');
  });

  it('never returns another tenant’s store from a scoped query', async () => {
    const alice = await makeUser();
    const bob = await makeUser();
    const aliceAccount = await makeAccount(alice.id, 'Alice Inc');
    const bobAccount = await makeAccount(bob.id, 'Bob Ltd');
    const aliceStore = await makeStore(aliceAccount.id);

    const aliceCtx = await requireMembership(alice.id, aliceAccount.id);
    const bobCtx = await requireMembership(bob.id, bobAccount.id);

    // Bob asking for Alice's store by ID gets nothing.
    expect(await getStore(bobCtx, aliceStore.id)).toBeNull();
    // Alice still sees it.
    expect((await getStore(aliceCtx, aliceStore.id))?.id).toBe(aliceStore.id);

    // Bob's store list contains only Bob's stores.
    await makeStore(bobAccount.id, 'bob-own-store');
    const bobStores = await listStores(bobCtx);
    expect(bobStores.map((s) => s.id)).not.toContain(aliceStore.id);
    expect(bobStores.every((s) => s.accountId === bobAccount.id)).toBe(true);
  });

  it('blocks cross-tenant updates and leaves the data untouched', async () => {
    const alice = await makeUser();
    const bob = await makeUser();
    const aliceAccount = await makeAccount(alice.id);
    const bobAccount = await makeAccount(bob.id);
    const aliceStore = await makeStore(aliceAccount.id, 'alice-store');

    const bobCtx = await requireMembership(bob.id, bobAccount.id);

    await expect(
      updateStore(bobCtx, aliceStore.id, {
        name: 'Hijacked',
        slug: 'alice-store',
        colorPrimary: '#ff0000',
        colorAccent: '#ff0000',
      }),
    ).rejects.toBeInstanceOf(NotFoundError);

    const [unchanged] = await db
      .select()
      .from(store)
      .where(eq(store.id, aliceStore.id));
    expect(unchanged?.name).toBe('Test Store');
    expect(unchanged?.slug).toMatch(/^alice-store/);

    const [settings] = await db
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.storeId, aliceStore.id));
    expect(settings?.colorPrimary).not.toBe('#ff0000');
  });

  it('lists merchant accounts only for the owning user', async () => {
    const alice = await makeUser();
    const bob = await makeUser();
    await makeAccount(alice.id, 'Alice Inc');

    const aliceAccounts = await listMerchantAccounts(alice.id);
    expect(aliceAccounts.map((r) => r.account.name)).toContain('Alice Inc');

    const bobAccounts = await listMerchantAccounts(bob.id);
    expect(bobAccounts).toHaveLength(0);
  });
});
