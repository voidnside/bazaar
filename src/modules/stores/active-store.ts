import { cookies } from 'next/headers';
import { cache } from 'react';
import type { MembershipContext } from '@/modules/merchant-accounts/service';
import { getStore } from './service';
import type { Store } from '@/db/schema';

const COOKIE = 'active_store';

export async function getActiveStoreId(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(COOKIE)?.value ?? null;
}

export async function setActiveStoreId(storeId: string | null): Promise<void> {
  const cookieStore = await cookies();
  if (storeId) {
    cookieStore.set(COOKIE, storeId, {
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
 * Resolve the active store: the cookie value is re-checked against the
 * caller's verified membership scope, so a foreign or stale ID resolves to
 * null instead of granting access.
 */
export const resolveActiveStore = cache(
  async (ctx: MembershipContext): Promise<Store | null> => {
    const storeId = await getActiveStoreId();
    if (!storeId) return null;
    return getStore(ctx, storeId);
  },
);
