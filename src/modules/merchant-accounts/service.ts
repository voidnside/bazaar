import { and, eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { merchantAccount, merchantMembership } from '@/db/schema';
import { NotFoundError } from '@/lib/errors';

export { NotFoundError };

export type MembershipContext = {
  userId: string;
  accountId: string;
  role: string;
};

/**
 * Authoritative membership check: every merchant/store operation resolves its
 * context here, never from a client-supplied ID alone (ARCHITECTURE.md).
 */
export async function requireMembership(
  userId: string,
  accountId: string,
): Promise<MembershipContext> {
  const [row] = await db
    .select({
      role: merchantMembership.role,
    })
    .from(merchantMembership)
    .where(
      and(
        eq(merchantMembership.userId, userId),
        eq(merchantMembership.accountId, accountId),
      ),
    )
    .limit(1);

  if (!row) throw new NotFoundError('No access to this merchant account');
  return { userId, accountId, role: row.role };
}

export async function createMerchantAccount(userId: string, name: string) {
  return db.transaction(async (tx) => {
    const [account] = await tx
      .insert(merchantAccount)
      .values({ id: crypto.randomUUID(), name })
      .returning();
    if (!account) throw new Error('Failed to create merchant account');

    await tx.insert(merchantMembership).values({
      id: crypto.randomUUID(),
      userId,
      accountId: account.id,
      role: 'owner',
    });

    return account;
  });
}

export async function listMerchantAccounts(userId: string) {
  const rows = await db
    .select({
      account: merchantAccount,
      role: merchantMembership.role,
    })
    .from(merchantMembership)
    .innerJoin(
      merchantAccount,
      eq(merchantMembership.accountId, merchantAccount.id),
    )
    .where(eq(merchantMembership.userId, userId));

  return rows;
}

/** Rename the merchant account behind a verified membership (ADR 0002). */
export async function renameAccount(
  ctx: MembershipContext,
  name: string,
): Promise<typeof merchantAccount.$inferSelect> {
  const [updated] = await db
    .update(merchantAccount)
    .set({ name: name.trim(), updatedAt: new Date() })
    .where(eq(merchantAccount.id, ctx.accountId))
    .returning();
  if (!updated) throw new NotFoundError('Merchant account not found');
  return updated;
}
