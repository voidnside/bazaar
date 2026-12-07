import { expect, test } from '@playwright/test';
import { onboardMerchant } from './helpers';

test.describe('category manager (ADR 0022)', () => {
  test('creates, renames, and enforces delete guards on a nested tree', async ({
    page,
  }) => {
    await onboardMerchant(page);
    await page.goto('/dashboard/categories');
    await expect(page.getByRole('heading', { name: 'Categories' })).toBeVisible();

    // --- Create parent ---
    await page.getByLabel('Name', { exact: true }).fill('Apparel');
    await page.getByLabel('Slug').fill('apparel');
    await page.getByRole('button', { name: 'Create category' }).click();
    await expect(page.getByText('Category created.').first()).toBeVisible();

    // --- Create child with Apparel as parent ---
    await page.getByLabel('Name', { exact: true }).fill('Tops');
    await page.getByLabel('Slug').fill('tops');
    await page.getByLabel('Parent (optional)').selectOption({ label: 'Apparel' });
    await page.getByRole('button', { name: 'Create category' }).click();
    await expect(page.getByText('Category created.').first()).toBeVisible();

    const tree = page.getByRole('list');
    await expect(tree.getByText('Apparel')).toBeVisible();
    await expect(tree.getByText('Tops')).toBeVisible();

    // --- Rename the child (anchor on the stable slug text: input values
    //     are not text content, so hasText cannot match them) ---
    const childRow = page.locator('li').filter({ hasText: '/tops' }).first();
    await childRow.locator('input[name="name"]').fill('T-Shirts');
    await childRow.getByRole('button', { name: 'Rename' }).click();
    await expect(childRow.locator('input[name="name"]')).toHaveValue('T-Shirts');

    // --- Delete guard: parent with children is blocked ---
    const parentRow = page.locator('li').filter({ hasText: '/apparel' }).first();
    await parentRow.getByRole('button', { name: 'Delete' }).click();
    await expect(
      parentRow.getByText('Move or delete subcategories first'),
    ).toBeVisible();

    // --- Delete the child, then the parent succeeds ---
    await childRow.getByRole('button', { name: 'Delete' }).click();
    await expect(page.locator('li').filter({ hasText: '/tops' })).toHaveCount(0);

    const parentAfter = page.locator('li').filter({ hasText: '/apparel' }).first();
    await parentAfter.getByRole('button', { name: 'Delete' }).click();
    await expect(page.locator('li').filter({ hasText: '/apparel' })).toHaveCount(0);
  });
});
