import { afterEach, describe, expect, it } from 'vitest';
import { checkRateLimit, resetRateLimits } from '@/lib/rate-limit';

afterEach(() => resetRateLimits());

describe('auth rate limiting (ADR 0020)', () => {
  it('blocks after the limit within the window', () => {
    const options = { limit: 3, windowMs: 60_000 };

    expect(checkRateLimit('login', 'a@b.c', options).allowed).toBe(true);
    expect(checkRateLimit('login', 'a@b.c', options).allowed).toBe(true);
    expect(checkRateLimit('login', 'a@b.c', options).allowed).toBe(true);

    const blocked = checkRateLimit('login', 'a@b.c', options);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
  });

  it('isolates identities and namespaces', () => {
    const options = { limit: 1, windowMs: 60_000 };

    expect(checkRateLimit('login', 'one@example.com', options).allowed).toBe(true);
    // Different identity in the same namespace is unaffected.
    expect(checkRateLimit('login', 'two@example.com', options).allowed).toBe(true);
    // Same identity in a different namespace is unaffected.
    expect(checkRateLimit('signup', 'one@example.com', options).allowed).toBe(true);
  });

  it('forgets attempts after the window expires', async () => {
    const options = { limit: 1, windowMs: 120 };

    expect(checkRateLimit('login', 'windowed@example.com', options).allowed).toBe(true);
    expect(checkRateLimit('login', 'windowed@example.com', options).allowed).toBe(false);

    await new Promise((resolve) => setTimeout(resolve, 160));

    expect(checkRateLimit('login', 'windowed@example.com', options).allowed).toBe(true);
  });

  it('resets all state', () => {
    const options = { limit: 1, windowMs: 60_000 };
    checkRateLimit('login', 'reset@example.com', options);
    expect(checkRateLimit('login', 'reset@example.com', options).allowed).toBe(false);

    resetRateLimits();
    expect(checkRateLimit('login', 'reset@example.com', options).allowed).toBe(true);
  });
});
