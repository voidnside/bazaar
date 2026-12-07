import { expect, test } from '@playwright/test';
import {
  clickEmailLink,
  login,
  signup,
  uniqueId,
  verifyEmail,
} from './helpers';

test.describe('authentication hardening (ADR 0020)', () => {
  test('signup requires email verification before login', async ({ page }) => {
    const email = `${uniqueId('verify')}@example.com`;
    const password = 'verify-passw0rd!';

    await signup(page, email, password);
    await expect(
      page.getByRole('heading', { name: 'Check your email' }),
    ).toBeVisible();

    // Login is blocked until the emailed link is opened.
    await page.goto('/login');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByText(/verify your email/i)).toBeVisible();

    // Open the link from the dev inbox, then sign in successfully.
    await verifyEmail(page, email);
    await login(page, email, password);
    await expect(page.getByText(email)).toBeVisible();
  });

  test('password reset link sets a new password', async ({ page }) => {
    const email = `${uniqueId('reset')}@example.com`;
    const oldPassword = 'old-passw0rd!';
    const newPassword = 'new-passw0rd!';

    await signup(page, email, oldPassword);
    await verifyEmail(page, email);

    await page.goto('/forgot-password');
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await page.waitForURL('**/forgot-password?sent=1');

    await clickEmailLink(page, email, '/api/auth/reset-password/');
    await page.waitForURL('**/reset-password**');
    await page.getByLabel('New password').fill(newPassword);
    await page.getByRole('button', { name: 'Set new password' }).click();
    await page.waitForURL('**/login**');

    // Old password no longer works; new one does. React 19 resets the form
    // after each action, so every attempt re-fills both fields.
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(oldPassword);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByText('Invalid email or password.')).toBeVisible();

    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(newPassword);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.waitForURL('**/dashboard**');
  });

  test('rate-limits repeated failed logins', async ({ page }) => {
    const email = `${uniqueId('ratelimit')}@example.com`;
    const password = 'correct-horse!';

    await signup(page, email, password);
    await verifyEmail(page, email);

    await page.goto('/login');
    const signInButton = page.getByRole('button', { name: 'Sign in', exact: true });
    const alert = page.locator('[role="alert"]').first();

    // React 19 resets the form after every attempt — refill both fields, and
    // wait for the button to re-enable so each attempt has fully completed
    // before the next (otherwise stale alerts race the assertions).
    for (let attempt = 0; attempt < 5; attempt++) {
      await page.getByLabel('Email').fill(email);
      await page.getByLabel('Password', { exact: true }).fill(`wrong-${attempt}`);
      await signInButton.click();
      await expect(signInButton).toBeEnabled();
      await expect(alert).toHaveText('Invalid email or password.');
    }

    // Sixth attempt inside the window is rejected before checking credentials.
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await signInButton.click();
    await expect(signInButton).toBeEnabled();
    await expect(page.getByText(/too many attempts/i)).toBeVisible();
  });
});
