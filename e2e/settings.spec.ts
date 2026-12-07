import { expect, test } from '@playwright/test';
import { login, onboardMerchant, signOut } from './helpers';

test.describe('account settings', () => {
  test('renames the merchant account and changes the password', async ({
    page,
  }) => {
    const { email, password } = await onboardMerchant(page);

    await page.goto('/dashboard/settings');
    await expect(page.getByText('Current password')).toBeVisible();

    // --- Rename ---
    await page.getByLabel('Merchant account name').fill('Renamed Goods Co');
    await page.getByRole('button', { name: 'Save name' }).click();
    await expect(page.getByText('Account renamed.')).toBeVisible();
    await expect(page.getByLabel('Merchant account name')).toHaveValue(
      'Renamed Goods Co',
    );

    // --- Wrong current password is rejected ---
    const newPassword = 'changed-passw0rd!';
    await page.getByLabel('Current password').fill('wrong-current');
    await page.getByLabel('New password').fill(newPassword);
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByText('Current password is incorrect.')).toBeVisible();

    // --- Correct change; prove it functionally (session cookie is replaced,
    //     so log out and back in with the new password) ---
    await page.getByLabel('Current password').fill(password);
    await page.getByLabel('New password').fill(newPassword);
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByText('Password updated.')).toBeVisible();

    await signOut(page);
    await login(page, email, newPassword);

    // Old password no longer works.
    await signOut(page);
    await page.goto('/login');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByText('Invalid email or password.')).toBeVisible();
  });
});
