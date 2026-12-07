import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { account, user } from '@/db/schema';
import { auth } from '@/modules/identity/auth';

const headers = () => new Headers();

describe('merchant authentication', () => {
  it('signs up a user and stores only a hashed password', async () => {
    const email = `signup-${randomUUID()}@example.com`;
    const password = 'sup3r-secret';

    const result = await auth.api.signUpEmail({
      body: { name: 'Ada Lovelace', email, password },
      headers: headers(),
    });

    expect(result.user.email).toBe(email);

    const [row] = await db.select().from(user).where(eq(user.email, email));
    expect(row).toBeDefined();

    const credentials = await db
      .select()
      .from(account)
      .where(eq(account.userId, row!.id));
    expect(credentials).toHaveLength(1);
    expect(credentials[0]!.password).toBeTruthy();
    expect(credentials[0]!.password).not.toBe(password);
    expect(credentials[0]!.providerId).toBe('credential');
  });

  it('rejects a duplicate signup', async () => {
    const email = `dupe-${randomUUID()}@example.com`;
    await auth.api.signUpEmail({
      body: { name: 'First', email, password: 'password123' },
      headers: headers(),
    });

    await expect(
      auth.api.signUpEmail({
        body: { name: 'Second', email, password: 'password123' },
        headers: headers(),
      }),
    ).rejects.toThrow();
  });

  it('signs in with correct credentials and rejects wrong ones', async () => {
    const email = `login-${randomUUID()}@example.com`;
    const password = 'correct-horse';
    await auth.api.signUpEmail({
      body: { name: 'Grace Hopper', email, password },
      headers: headers(),
    });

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

  it('resolves a session from its signed cookie', async () => {
    const email = `session-${randomUUID()}@example.com`;
    const password = 'password123';
    await auth.api.signUpEmail({
      body: { name: 'Alan Turing', email, password },
      headers: headers(),
    });

    // The session cookie carries an HMAC signature; the browser would send
    // exactly this value, so the test must too.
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
      headers: new Headers({
        cookie: cookie!.split(';')[0],
      }),
    });

    expect(session?.user.email).toBe(email);
  });
});
