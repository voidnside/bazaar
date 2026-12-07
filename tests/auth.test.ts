import { randomUUID } from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { db } from '@/db/client';
import { account, sentEmail, user } from '@/db/schema';
import { auth } from '@/modules/identity/auth';
import { resetRateLimits } from '@/lib/rate-limit';

const headers = () => new Headers();

/** Complete the verification flow the way the emailed link does. */
async function verifyEmailFor(email: string): Promise<void> {
  // better-auth signs verification tokens as stateless JWTs; the dev email
  // body carries the exact link a user would click. The send runs as a
  // background task, so poll briefly for the message to land.
  let token: string | undefined;
  for (let attempt = 0; attempt < 20 && !token; attempt++) {
    const [mail] = await db
      .select()
      .from(sentEmail)
      .where(eq(sentEmail.recipient, email))
      .orderBy(desc(sentEmail.createdAt))
      .limit(1);
    token = mail?.body.match(/token=([A-Za-z0-9._~-]+)/)?.[1];
    if (!token) await new Promise((resolve) => setTimeout(resolve, 50));
  }
  if (!token) throw new Error(`no verification link for ${email}`);

  await auth.api.verifyEmail({ query: { token }, headers: headers() });
}

describe('merchant authentication', () => {
  it('signs up a user, stores only a hashed password, and emails a verification link', async () => {
    resetRateLimits();
    const email = `signup-${randomUUID()}@example.com`;
    const password = 'sup3r-secret';

    await auth.api.signUpEmail({
      body: { name: 'Ada Lovelace', email, password },
      headers: headers(),
    });

    const [row] = await db.select().from(user).where(eq(user.email, email));
    expect(row).toBeDefined();
    expect(row?.emailVerified).toBe(false);

    const credentials = await db
      .select()
      .from(account)
      .where(eq(account.userId, row!.id));
    expect(credentials).toHaveLength(1);
    expect(credentials[0]!.password).toBeTruthy();
    expect(credentials[0]!.password).not.toBe(password);
    expect(credentials[0]!.providerId).toBe('credential');

    // Verification email recorded by the dev transport (ADR 0020).
    const emails = await db
      .select()
      .from(sentEmail)
      .where(eq(sentEmail.recipient, email));
    expect(emails.some((mail) => mail.subject.includes('Verify'))).toBe(true);
  });

  it('never creates a second user on duplicate signup', async () => {
    resetRateLimits();
    const email = `dupe-${randomUUID()}@example.com`;

    await auth.api.signUpEmail({
      body: { name: 'First', email, password: 'password123' },
      headers: headers(),
    });
    // Depending on verification state this may throw or return a null token;
    // the invariant is that exactly one user row exists.
    await auth.api
      .signUpEmail({
        body: { name: 'Second', email, password: 'password123' },
        headers: headers(),
      })
      .catch(() => undefined);

    const rows = await db.select().from(user).where(eq(user.email, email));
    expect(rows).toHaveLength(1);
  });

  it('blocks sign-in until the email is verified, then allows it', async () => {
    resetRateLimits();
    const email = `login-${randomUUID()}@example.com`;
    const password = 'correct-horse';
    await auth.api.signUpEmail({
      body: { name: 'Grace Hopper', email, password },
      headers: headers(),
    });

    await expect(
      auth.api.signInEmail({
        body: { email, password },
        headers: headers(),
      }),
    ).rejects.toThrow(/not verified/i);

    await verifyEmailFor(email);

    const session = await auth.api.signInEmail({
      body: { email, password },
      headers: headers(),
    });
    expect(session.token).toBeTruthy();

    await expect(
      auth.api.signInEmail({
        body: { email, password: 'wrong-password' },
        headers: headers(),
      }),
    ).rejects.toThrow();
  });

  it('resolves a session from its signed cookie after verification', async () => {
    resetRateLimits();
    const email = `session-${randomUUID()}@example.com`;
    const password = 'password123';
    await auth.api.signUpEmail({
      body: { name: 'Alan Turing', email, password },
      headers: headers(),
    });
    await verifyEmailFor(email);

    const { headers: signInHeaders } = await auth.api.signInEmail({
      body: { email, password },
      headers: headers(),
      returnHeaders: true,
    });
    const cookie = signInHeaders
      .getSetCookie()
      .find((value) => value.startsWith('better-auth.session_token='));
    expect(cookie).toBeTruthy();

    const session = await auth.api.getSession({
      headers: new Headers({ cookie: cookie!.split(';')[0] }),
    });

    expect(session?.user.email).toBe(email);
    expect(session?.user.emailVerified).toBe(true);
  });
});
