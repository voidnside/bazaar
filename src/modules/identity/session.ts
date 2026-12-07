import { cache } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { auth } from './auth';

export type Session = NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>;

/**
 * Session read, memoized per render pass. This is the secure check: the
 * session token is validated against the database, not trusted from the
 * cookie alone.
 */
export const getSession = cache(async (): Promise<Session | null> => {
  try {
    return await auth.api.getSession({ headers: await headers() });
  } catch (error) {
    // Next's prerender "hanging promise" for dynamic APIs (headers/cookies)
    // must propagate to React so the route stays a dynamic hole. Converting
    // it to null would bake redirect('/login') into the static shell.
    const message = error instanceof Error ? error.message : '';
    const digest = (error as { digest?: string })?.digest ?? '';
    if (/HANGING_PROMISE|During prerendering/.test(message + digest)) {
      throw error;
    }
    console.error('[getSession] failed:', error);
    return null;
  }
});

/** Require a signed-in user; redirects to /login otherwise. */
export async function requireUser(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect('/login');
  return session;
}
