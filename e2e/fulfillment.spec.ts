import { expect, test } from '@playwright/test';
import {
  buyFirstVariant,
  createPublishedProduct,
  createTypeWithAttribute,
  onboardMerchant,
  uniqueId,
} from './helpers';

test.describe('fulfillment (Phase 5)', () => {
  test('merchant fulfills with tracking; buyer sees it; refund restocks', async ({
    page,
  }) => {
    const { storeSlug } = await onboardMerchant(page);
    await createTypeWithAttribute(page, 'Ship Type', 'Size', ['S', 'M']);
    const productSlug = uniqueId('ship-product');
    await createPublishedProduct(page, {
      name: 'Shippable Product',
      slug: productSlug,
      attributeValue: 'S',
      price: '25.00',
      stock: '5',
    });

    // Buy it (stock 5 → 4).
    const buyerEmail = `${uniqueId('shipper')}@example.com`;
    await buyFirstVariant(page, storeSlug, productSlug, buyerEmail);
    await page.getByRole('button', { name: 'Simulate successful payment' }).click();
    await page.waitForURL('**/orders/**');
    const buyerOrderUrl = page.url();
    await expect(page.getByText('Paid', { exact: true }).first()).toBeVisible();

    // --- Merchant: fulfill the physical line with tracking ---
    await page.goto('/dashboard/orders');
    const paidRow = page
      .locator('li')
      .filter({ hasText: buyerEmail })
      .filter({ hasText: 'paid' });
    await paidRow.getByRole('link', { name: 'View' }).click();
    await page.waitForURL('**/dashboard/orders/**');

    await page.getByPlaceholder('Tracking number (optional)').fill('E2E-TRACK-1');
    await page.getByRole('button', { name: 'Mark fulfilled' }).click();
    // The form unmounts once fulfilled; assert the durable line state.
    await expect(
      page.getByText(/Physical: fulfilled · tracking E2E-TRACK-1/),
    ).toBeVisible();
    await expect(page.getByText('Fulfilled').first()).toBeVisible();

    // --- Buyer: sees shipped state with tracking ---
    await page.goto(buyerOrderUrl);
    await expect(page.getByText(/Shipped · tracking E2E-TRACK-1/)).toBeVisible();

    // --- Merchant: refund → order refunded, stock restored 4 → 5 ---
    await page.goto('/dashboard/orders');
    await paidRow.getByRole('link', { name: 'View' }).click();
    await page.waitForURL('**/dashboard/orders/**');
    await page.getByRole('button', { name: 'Issue full refund' }).click();
    // The refund button unmounts once the order leaves `paid`; assert the
    // durable state instead of the transient success message.
    await expect(page.getByText('refunded').first()).toBeVisible();
    await expect(
      page.getByRole('heading', { name: /Order .* refunded/ }),
    ).toBeVisible();

    await page.goto(`/stores/${storeSlug}/products/${productSlug}`);
    await expect(page.getByText('In stock (5)')).toBeVisible();
  });

  test('paid digital order unlocks an entitlement-gated download', async ({
    page,
    request,
  }) => {
    const { storeSlug } = await onboardMerchant(page);
    await createTypeWithAttribute(page, 'Digital Type', 'Format', ['Standard']);
    const productSlug = uniqueId('digital-product');
    await createPublishedProduct(page, {
      name: 'Digital Product',
      slug: productSlug,
      attributeValue: 'Standard',
      price: '9.99',
      digital: true,
    });

    // Digital checkout: no shipping fields.
    const buyerEmail = `${uniqueId('downloader')}@example.com`;
    await buyFirstVariant(page, storeSlug, productSlug, buyerEmail);
    await expect(page.getByLabel('Full name')).toHaveCount(0);
    await page.getByRole('button', { name: 'Simulate successful payment' }).click();
    await page.waitForURL('**/orders/**');

    await expect(page.getByText('Digital delivery unlocked')).toBeVisible();
    const download = page.getByRole('link', { name: 'Download' });
    await expect(download).toBeVisible();

    // The entitlement-gated URL serves the file to the buyer…
    const href = await download.getAttribute('href');
    const ok = await request.get(`http://localhost:3200${href}`);
    expect(ok.status()).toBe(200);
    expect(ok.headers()['content-type']).toContain('zip');

    // …but a wrong order token is refused.
    const tampered = await request.get(
      `http://localhost:3200${href!.replace(/order=[a-f0-9-]+/, `order=${uniqueId('bogus')}`)}`,
    );
    expect(tampered.status()).toBe(403);
  });
});
