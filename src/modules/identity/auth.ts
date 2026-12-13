import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { nextCookies } from 'better-auth/next-js';
import { db } from '@/db/client';
import { account, session, user, verification } from '@/db/schema';
import { sendEmailSafe } from '@/modules/email/provider';

/**
 * Merchant authentication (ADR 0020): email + password through better-auth.
 * Sessions are database-backed so they can be verified and revoked server-side.
 *
 * Hardening (ADR 0020 mitigations):
 * - email verification is required before a session is created;
 * - password resets revoke all other sessions;
 * - auth actions are rate-limited at the call sites (src/lib/rate-limit.ts).
 */
export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: 'pg',
    schema: { user, session, account, verification },
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    requireEmailVerification: true,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user: target, url }) => {
      // Fire-and-forget: never await email on the auth path (timing).
      void sendEmailSafe({
        to: target.email,
        subject: 'Reset your Bazaar password',
        text: `Reset your password by opening this link (valid for 1 hour):\n\n${url}\n\nIf you did not request this, ignore this email.`,
      });
    },
  },
  emailVerification: {
    sendVerificationEmail: async ({ user: target, url }) => {
      void sendEmailSafe({
        to: target.email,
        subject: 'Verify your Bazaar email',
        text: `Confirm your email address by opening this link:\n\n${url}\n\nIf you did not create an account, ignore this email.`,
      });
    },
  },
  // nextCookies must be the last plugin: it sets cookies from server actions.
  plugins: [nextCookies()],
});

export type Auth = typeof auth;
