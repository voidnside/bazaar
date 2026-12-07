import { expect, type Page } from '@playwright/test';

/** Unique-per-call identifiers so parallel-free runs stay isolated. */
let seq = 0;
export function uniqueId(prefix: string): string {
  seq += 1;
  return `${prefix}-${Date.now().toString(36)}-${seq}`;
}

let ipSeq = 0;
/** Unique client IP per auth action so rate-limit buckets stay independent. */
async function uniqueIp(page: Page): Promise<void> {
  ipSeq += 1;
  await page.setExtraHTTPHeaders({
    'x-forwarded-for': `10.9.${Math.floor(ipSeq / 250)}.${(ipSeq % 250) + 1}`,
  });
}

export async function signup(
  page: Page,
  email: string,
  password: string,
  name = 'E2E Merchant',
): Promise<void> {
  await uniqueIp(page);
  await page.goto('/signup');
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL('**/verify-email**');
}

/** Open the dev inbox and click the first matching link in the given email. */
export async function clickEmailLink(
  page: Page,
  recipient: string,
  hrefIncludes: string,
): Promise<void> {
  await page.goto('/dev/inbox');
  const link = page
    .locator('li')
    .filter({ hasText: recipient })
    .locator(`a[href*="${hrefIncludes}"]`)
    .first();
  await expect(link).toBeVisible();
  await link.click();
}

export async function verifyEmail(page: Page, email: string): Promise<void> {
  await clickEmailLink(page, email, '/api/auth/verify-email');
}

export async function login(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await uniqueIp(page);
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('**/dashboard**');
}

export async function signOut(page: Page): Promise<void> {
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.waitForURL('**/login**');
}

/** Signup → verify via dev inbox → login. Returns the credentials used. */
export async function onboardMerchant(
  page: Page,
  options: { accountName?: string; storeName?: string; storeSlug?: string } = {},
): Promise<{ email: string; password: string; storeSlug: string }> {
  const email = `${uniqueId('merchant')}@example.com`;
  const password = 'e2e-passw0rd!';
  const storeSlug = options.storeSlug ?? uniqueId('store');

  await signup(page, email, password);
  await verifyEmail(page, email);
  await login(page, email, password);

  // Merchant account (verified-email gate passes here).
  await page
    .getByLabel('Merchant account name')
    .fill(options.accountName ?? 'E2E Account');
  await page.getByRole('button', { name: 'Create merchant account' }).click();
  await page.waitForURL('**/dashboard');

  // Store.
  await page.goto('/dashboard/stores/new');
  await page.getByLabel('Store name').fill(options.storeName ?? 'E2E Store');
  await page.getByLabel('Slug').fill(storeSlug);
  await page.getByLabel('Currency').selectOption('USD');
  await page.getByRole('button', { name: 'Create store' }).click();
  await page.waitForURL('**/dashboard');

  // Activate the store: catalog pages require an active-store cookie.
  await page.getByRole('button', { name: 'Make active' }).click();
  await page.waitForURL('**/dashboard/stores/**');

  // Connect the dev payment account (required before checkout).
  await page.goto('/dashboard/payments');
  await page
    .getByRole('button', { name: 'Connect payment account' })
    .click();
  await expect(page.getByText(/acct_dev_/)).toBeVisible();

  return { email, password, storeSlug };
}

/** Create a product type and a filterable select attribute on it. */
export async function createTypeWithAttribute(
  page: Page,
  typeName: string,
  attributeLabel: string,
  options: string[],
): Promise<void> {
  await page.goto('/dashboard/types');
  await page.getByLabel('Product type name').fill(typeName);
  await page.getByRole('button', { name: 'Create product type' }).click();
  await page.waitForURL('**/dashboard/types/**');

  await page.getByLabel('Label', { exact: true }).fill(attributeLabel);
  await page.getByLabel('Type', { exact: true }).selectOption('select');
  await page.getByLabel(/Options/).fill(options.join('\n'));
  await page.getByRole('button', { name: 'Add attribute' }).click();
  await expect(page.getByText('Saved.').first()).toBeVisible();

  // Make it filterable for storefront facets.
  const row = page.locator('form').filter({
    has: page.locator(`input[name="label"][value="${attributeLabel}"]`),
  });
  await row.locator('input[name="filterable"]').check();
  await row.getByRole('button', { name: 'Save' }).click();
  await expect(row.getByText('Saved.')).toBeVisible();
}

/** Create a product with one attribute value, set price/stock, publish it. */
export async function createPublishedProduct(
  page: Page,
  options: {
    name: string;
    slug: string;
    attributeValue: string;
    price: string;
    stock?: string;
    digital?: boolean;
  },
): Promise<void> {
  await page.goto('/dashboard/products');
  await page.getByLabel('Name').fill(options.name);
  await page.getByLabel('Slug').fill(options.slug);
  await page.getByRole('button', { name: 'Create product as draft' }).click();
  await page.waitForURL('**/dashboard/products/**');

  // Attribute value (select on the editor form).
  await page.locator('select[name^="attr_"]').selectOption({
    label: options.attributeValue,
  });
  await page.getByRole('button', { name: 'Save product' }).click();
  await expect(page.getByText('Save product')).toBeVisible();

  // Price / stock / fulfillment on the default variant (first variant form).
  const variantRow = page
    .locator('form')
    .filter({ has: page.locator('input[name="sku"]') })
    .first();
  await variantRow.locator('input[name="price"]').fill(options.price);
  if (options.digital) {
    await variantRow.locator('select[name="fulfillmentMode"]').selectOption('digital');
  } else {
    await variantRow.locator('input[name="stock"]').fill(options.stock ?? '5');
  }
  await variantRow.getByRole('button', { name: 'Save variant' }).click();
  await expect(variantRow.getByText('Variant saved.')).toBeVisible();

  if (options.digital) {
    // Attach a private file to the variant. The file form is a sibling of
    // the variant form inside the same <li>, so scope to the list item.
    const variantItem = page
      .locator('li')
      .filter({ has: page.locator('input[name="sku"]') })
      .first();
    const fileInput = variantItem.locator('input[type="file"]');
    if ((await fileInput.count()) === 0) {
      throw new Error('no file input inside variant list item');
    }
    await fileInput.setInputFiles('e2e/fixtures/sample.zip');
    await variantItem.getByRole('button', { name: 'Upload', exact: true }).click();
    await expect(variantItem.getByText('sample.zip')).toBeVisible();
  }

  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('published').first()).toBeVisible();
}

/** Buy the first sellable variant of a product and complete dev checkout. */
export async function buyFirstVariant(
  page: Page,
  storeSlug: string,
  productSlug: string,
  buyerEmail: string,
): Promise<void> {
  await page.goto(`/stores/${storeSlug}/products/${productSlug}`);
  const row = page.locator('tr').filter({
    has: page.getByRole('button', { name: 'Add to cart' }),
  });
  const buyRow = row.filter({ hasNot: page.locator('[disabled]') }).first();
  await buyRow.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByText('Added to cart')).toBeVisible();

  await page.goto(`/stores/${storeSlug}/cart`);
  await page.getByRole('link', { name: 'Checkout' }).click();
  await page.waitForURL('**/checkout**');

  await page.getByLabel('Email').fill(buyerEmail);
  if (await page.getByLabel('Full name').isVisible().catch(() => false)) {
    await page.getByLabel('Full name').fill('E2E Buyer');
    await page.getByLabel('Address').fill('1 Test Street');
    await page.getByLabel('City').fill('Testville');
    await page.getByLabel('Postal code').fill('12345');
    await page.getByLabel('Country').fill('US');
  }
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await page.waitForURL('**/dev-pay/**');
}
