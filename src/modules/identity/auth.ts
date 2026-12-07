import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { nextCookies } from 'better-auth/next-js';
import { db } from '@/db/client';
import { account, session, user, verification } from '@/db/schema';

/**
 * Merchant authentication (ADR 0020): email + password through better-auth.
 * Sessions are database-backed so they can be verified and revoked server-side.
 */
export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: 'pg',
    schema: { user, session, account, verification },
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // refresh daily
    cookieCache: {
      enabled: true,
      maxAge: 60 * 5, // 5 minutes; real check stays in the DAL
    },
  },
  // nextCookies must be the last plugin: it sets cookies from server actions.
  plugins: [nextCookies()],
});

export type Auth = typeof auth;
