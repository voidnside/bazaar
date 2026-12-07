import { expect, test } from '@playwright/test';
import {
  buyFirstVariant,
  createPublishedProduct,
  createTypeWithAttribute,
  onboardMerchant,
  uniqueId,
} from './helpers';

test.describe('catalog → storefront → checkout', () => {
  test('merchant builds a catalog that shoppers filter, buy, and pay for', async ({
    page,
  }) => {
    const { storeSlug } = await onboardMerchant(page);

    // --- Merchant: product type with a filterable select attribute ---
    await createTypeWithAttribute(page, 'E2E Type', 'Finish', [
      'Matte',
      'Glossy',
    ]);

    // --- Merchant: publish a product with a value, price, and stock ---
    const productSlug = uniqueId('e2e-product');
    await createPublishedProduct(page, {
      name: 'E2E Product',
      slug: productSlug,
      attributeValue: 'Matte',
      price: '19.99',
      stock: '5',
    });

    // --- Storefront: published product is visible ---
    await page.goto(`/stores/${storeSlug}`);
    await expect(page.getByText('E2E Product')).toBeVisible();
    await expect(page.getByText(/From 19\.99 USD/)).toBeVisible();

    // --- Filter: matching value shows it, non-matching empties the grid ---
    await page.getByLabel('Matte', { exact: true }).check();
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByText('E2E Product')).toBeVisible();

    await page.goto(`/stores/${storeSlug}`);
    await page.getByLabel('Glossy', { exact: true }).check();
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByText('No products match the selected filters')).toBeVisible();

    // --- Buy: add to cart → checkout → dev payment → paid ---
    const buyerEmail = `${uniqueId('buyer')}@example.com`;
    await buyFirstVariant(page, storeSlug, productSlug, buyerEmail);

    await page.getByRole('button', { name: 'Simulate successful payment' }).click();
    await page.waitForURL('**/orders/**');
    await expect(page.getByText('Paid', { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/Ships after payment/)).toBeVisible();

    // --- Second checkout that fails: cancelled, stock released ---
    await page.goto(`/stores/${storeSlug}/products/${productSlug}`);
    const row = page.locator('tr').filter({
      has: page.getByRole('button', { name: 'Add to cart' }),
    });
    await row.first().getByRole('button', { name: 'Add to cart' }).click();
    await expect(page.getByText('Added to cart')).toBeVisible();

    await page.goto(`/stores/${storeSlug}/cart`);
    await page.getByRole('link', { name: 'Checkout' }).click();
    await page.waitForURL('**/checkout**');
    await page.getByLabel('Email').fill(`${uniqueId('buyer2')}@example.com`);
    await page.getByLabel('Full name').fill('Second Buyer');
    await page.getByLabel('Address').fill('2 Retry Road');
    await page.getByLabel('City').fill('Testville');
    await page.getByLabel('Postal code').fill('12345');
    await page.getByLabel('Country').fill('US');
    await page.getByRole('button', { name: 'Continue to payment' }).click();
    await page.waitForURL('**/dev-pay/**');

    await page.getByRole('button', { name: 'Simulate failed payment' }).click();
    await page.waitForURL('**/orders/**');
    await expect(page.getByText('Cancelled', { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/reserved stock was released/)).toBeVisible();
  });

  test('replaying a successful webhook does not change the order', async ({
    page,
  }) => {
    const { storeSlug } = await onboardMerchant(page);
    await createTypeWithAttribute(page, 'Replay Type', 'Color', ['Red']);
    const productSlug = uniqueId('replay-product');
    await createPublishedProduct(page, {
      name: 'Replay Product',
      slug: productSlug,
      attributeValue: 'Red',
      price: '10.00',
      stock: '3',
    });

    await buyFirstVariant(page, storeSlug, productSlug, 'replay@example.com');
    const sessionUrl = page.url(); // /dev-pay/dev_cs_...
    await page.getByRole('button', { name: 'Simulate successful payment' }).click();
    await page.waitForURL('**/orders/**');
    await expect(page.getByText('Paid', { exact: true }).first()).toBeVisible();

    // Return to the simulator and replay the identical event.
    await page.goto(sessionUrl);
    await page.getByRole('button', { name: 'Replay last webhook' }).click();
    await page.waitForURL('**/orders/**');
    await expect(page.getByText(/duplicate event ID was acknowledged/)).toBeVisible();
    await expect(page.getByText('Paid', { exact: true }).first()).toBeVisible();
  });
});
