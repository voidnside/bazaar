import { and, eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { store, storeSettings } from '@/db/schema';
import type { MembershipContext } from '@/modules/merchant-accounts/service';
import { NotFoundError } from '@/modules/merchant-accounts/service';
import type { CreateStoreInput, UpdateStoreInput } from './validation';

/**
 * Every query is scoped by accountId from a verified MembershipContext, so a
 * store outside the caller's merchant account is never returned.
 */
export async function listStores(ctx: MembershipContext) {
  return db
    .select()
    .from(store)
    .where(eq(store.accountId, ctx.accountId))
    .orderBy(store.name);
}

/** Returns null when the store does not exist *or* belongs to another account. */
export async function getStore(
  ctx: MembershipContext,
  storeId: string,
): Promise<(typeof store.$inferSelect) | null> {
  const [row] = await db
    .select()
    .from(store)
    .where(and(eq(store.id, storeId), eq(store.accountId, ctx.accountId)))
    .limit(1);
  return row ?? null;
}

/** Like getStore, but throws NotFoundError for a foreign or missing store. */
export async function requireStore(
  ctx: MembershipContext,
  storeId: string,
): Promise<typeof store.$inferSelect> {
  const row = await getStore(ctx, storeId);
  if (!row) throw new NotFoundError('Store not found');
  return row;
}

export async function getStoreSettings(storeId: string) {
  const [row] = await db
    .select()
    .from(storeSettings)
    .where(eq(storeSettings.storeId, storeId))
    .limit(1);
  return row ?? null;
}

export async function createStore(ctx: MembershipContext, input: CreateStoreInput) {
  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(store)
      .values({
        id: crypto.randomUUID(),
        accountId: ctx.accountId,
        name: input.name,
        slug: input.slug,
        currency: input.currency,
      })
      .returning();
    if (!created) throw new Error('Failed to create store');

    await tx.insert(storeSettings).values({ storeId: created.id });
    return created;
  });
}

export async function updateStore(
  ctx: MembershipContext,
  storeId: string,
  input: UpdateStoreInput & { shippingAmount?: number },
) {
  const existing = await getStore(ctx, storeId);
  if (!existing) throw new NotFoundError('Store not found');

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(store)
      .set({
        name: input.name,
        slug: input.slug,
        updatedAt: new Date(),
      })
      .where(and(eq(store.id, storeId), eq(store.accountId, ctx.accountId)))
      .returning();
    if (!updated) throw new NotFoundError('Store not found');

    await tx
      .insert(storeSettings)
      .values({
        storeId,
        logoUrl: input.logoUrl || null,
        colorPrimary: input.colorPrimary,
        colorAccent: input.colorAccent,
        ...(input.shippingAmount !== undefined
          ? { shippingAmount: input.shippingAmount }
          : {}),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: storeSettings.storeId,
        set: {
          logoUrl: input.logoUrl || null,
          colorPrimary: input.colorPrimary,
          colorAccent: input.colorAccent,
          ...(input.shippingAmount !== undefined
            ? { shippingAmount: input.shippingAmount }
            : {}),
          updatedAt: new Date(),
        },
      });

    return updated;
  });
}
