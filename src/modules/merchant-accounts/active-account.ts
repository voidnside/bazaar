import { cookies } from 'next/headers';
import { cache } from 'react';
import { eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { merchantMembership } from '@/db/schema';
import {
  listMerchantAccounts,
  requireMembership,
  type MembershipContext,
} from './service';

const COOKIE = 'active_account';

export async function getActiveAccountId(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(COOKIE)?.value ?? null;
}

export async function setActiveAccountId(accountId: string | null): Promise<void> {
  const cookieStore = await cookies();
  if (accountId) {
    cookieStore.set(COOKIE, accountId, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 30,
    });
  } else {
    cookieStore.delete(COOKIE);
  }
}

/**
 * Resolve the active merchant account for this user:
 * 1. the cookie value, but only if membership exists (never trust the client);
 * 2. otherwise the user's only membership (auto-selected).
 * Returns null when the user must choose.
 */
export const resolveActiveAccount = cache(
  async (userId: string): Promise<MembershipContext | null> => {
    const activeId = await getActiveAccountId();
    if (activeId) {
      try {
        return await requireMembership(userId, activeId);
      } catch {
        // Stale or foreign account ID: fall through to auto-selection.
      }
    }

    const accounts = await listMerchantAccounts(userId);
    if (accounts.length === 1 && accounts[0]) {
      return requireMembership(userId, accounts[0].account.id);
    }
    return null;
  },
);

/** Number of memberships, for deciding whether the user must choose. */
export async function countMemberships(userId: string): Promise<number> {
  const rows = await db
    .select({ id: merchantMembership.id })
    .from(merchantMembership)
    .where(eq(merchantMembership.userId, userId));
  return rows.length;
}
