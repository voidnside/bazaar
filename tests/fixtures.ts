import { randomUUID } from 'node:crypto';
import { db } from '@/db/client';
import {
  merchantAccount,
  merchantMembership,
  store,
  storeSettings,
  user,
} from '@/db/schema';

/**
 * Test fixtures. These bypass the service layer on purpose so tests can set
 * up arbitrary tenant arrangements (including cross-tenant ones).
 */

export async function makeUser(email = `user-${randomUUID()}@example.com`) {
  const [row] = await db
    .insert(user)
    .values({
      id: randomUUID(),
      name: 'Test User',
      email,
      emailVerified: true,
    })
    .returning();
  if (!row) throw new Error('failed to create user');
  return row;
}

export async function makeAccount(ownerId: string, name = 'Test Account') {
  const [account] = await db
    .insert(merchantAccount)
    .values({ id: randomUUID(), name })
    .returning();
  if (!account) throw new Error('failed to create account');

  await db.insert(merchantMembership).values({
    id: randomUUID(),
    userId: ownerId,
    accountId: account.id,
    role: 'owner',
  });

  return account;
}

export async function makeStore(accountId: string, slug?: string) {
  // Slugs are globally unique; tests share one database, so suffix always.
  const uniqueSlug = slug
    ? `${slug}-${randomUUID().slice(0, 8)}`
    : `store-${randomUUID().slice(0, 8)}`;
  const [row] = await db
    .insert(store)
    .values({
      id: randomUUID(),
      accountId,
      name: 'Test Store',
      slug: uniqueSlug,
    })
    .returning();
  if (!row) throw new Error('failed to create store');

  await db.insert(storeSettings).values({ storeId: row.id });
  return row;
}
