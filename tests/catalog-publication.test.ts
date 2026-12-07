import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { product, variant } from '@/db/schema';
import { ValidationError } from '@/modules/catalog/errors';
import {
  createAttribute,
  createProductType,
} from '@/modules/catalog/type-service';
import {
  createProduct,
  listProducts,
  publishProduct,
  setPublicationState,
  updateProduct,
} from '@/modules/catalog/product-service';
import { requireMembership } from '@/modules/merchant-accounts/service';
import { makeAccount, makeStore, makeUser } from './fixtures';

async function setup() {
  const user = await makeUser();
  const account = await makeAccount(user.id);
  const store = await makeStore(account.id);
  const ctx = await requireMembership(user.id, account.id);
  return { ctx, store };
}

describe('products and publication (ADR 0017)', () => {
  it('creates a product with one default variant', async () => {
    const { ctx, store } = await setup();
    const type = await createProductType(ctx, store.id, 'Simple');

    const created = await createProduct(ctx, store.id, {
      productTypeId: type.id,
      name: 'Plain Product',
      slug: 'plain-product',
      values: {},
    });

    expect(created.publicationState).toBe('draft');

    const variants = await db
      .select()
      .from(variant)
      .where(eq(variant.productId, created.id));
    expect(variants).toHaveLength(1);
    expect(variants[0]?.combination).toEqual({});
    expect(variants[0]?.sku).toBe('plain-product-default');
  });

  it('rejects duplicate slugs within a store', async () => {
    const { ctx, store } = await setup();
    const type = await createProductType(ctx, store.id, 'Slugtest');

    await createProduct(ctx, store.id, {
      productTypeId: type.id,
      name: 'First',
      slug: 'same-slug',
      values: {},
    });

    await expect(
      createProduct(ctx, store.id, {
        productTypeId: type.id,
        name: 'Second',
        slug: 'same-slug',
        values: {},
      }),
    ).rejects.toMatchObject({ name: 'ConflictError' });
  });

  it('gates publishing on required attributes', async () => {
    const { ctx, store } = await setup();
    const type = await createProductType(ctx, store.id, 'Required');
    const title = await createAttribute(ctx, store.id, type.id, {
      label: 'Title',
      dataType: 'text',
      required: true,
    });

    const created = await createProduct(ctx, store.id, {
      productTypeId: type.id,
      name: 'Incomplete',
      slug: 'incomplete-product',
      values: {},
    });

    // Publish gate rejects the missing required value.
    await expect(
      publishProduct(ctx, store.id, created.id),
    ).rejects.toBeInstanceOf(ValidationError);

    // Draft edits are never blocked by the missing required field.
    const edited = await updateProduct(ctx, store.id, created.id, {
      name: 'Incomplete renamed',
      slug: 'incomplete-product',
      values: {},
    });
    expect(edited.name).toBe('Incomplete renamed');

    // Fill it in, then publish succeeds.
    await updateProduct(ctx, store.id, created.id, {
      name: 'Complete',
      slug: 'incomplete-product',
      values: { [title.id]: 'Now with title' },
    });
    const published = await publishProduct(ctx, store.id, created.id);
    expect(published.publicationState).toBe('published');
  });

  it('grandfathers published products when a required field is added', async () => {
    const { ctx, store } = await setup();
    const type = await createProductType(ctx, store.id, 'Evolving');

    const created = await createProduct(ctx, store.id, {
      productTypeId: type.id,
      name: 'Legacy Product',
      slug: 'legacy-product',
      values: {},
    });
    await setPublicationState(ctx, store.id, created.id, 'published');

    // Merchant adds a required field to the in-use type.
    await createAttribute(ctx, store.id, type.id, {
      label: 'Care instructions',
      dataType: 'text',
      required: true,
    });

    // Nothing is auto-unpublished.
    const [stillLive] = await db
      .select()
      .from(product)
      .where(eq(product.id, created.id));
    expect(stillLive?.publicationState).toBe('published');

    // The dashboard flags it as incomplete.
    const listed = await listProducts(ctx, store.id);
    const row = listed.find((r) => r.product.id === created.id);
    expect(row?.incomplete).toBe(true);

    // Unpublish → edit with missing value allowed → republish blocked.
    await setPublicationState(ctx, store.id, created.id, 'draft');
    await updateProduct(ctx, store.id, created.id, {
      name: 'Legacy Product v2',
      slug: 'legacy-product',
      values: {},
    });
    await expect(
      publishProduct(ctx, store.id, created.id),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('rejects invalid values on update too', async () => {
    const { ctx, store } = await setup();
    const type = await createProductType(ctx, store.id, 'Numbers');
    const count = await createAttribute(ctx, store.id, type.id, {
      label: 'Count',
      dataType: 'number',
    });

    const created = await createProduct(ctx, store.id, {
      productTypeId: type.id,
      name: 'Counted',
      slug: 'counted-product',
      values: { [count.id]: 3 },
    });

    await expect(
      updateProduct(ctx, store.id, created.id, {
        name: 'Counted',
        slug: 'counted-product',
        values: { [count.id]: 'not-a-number' },
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('supports draft, published, and archived states', async () => {
    const { ctx, store } = await setup();
    const type = await createProductType(ctx, store.id, 'States');
    const created = await createProduct(ctx, store.id, {
      productTypeId: type.id,
      name: 'Stated',
      slug: 'stated-product',
      values: {},
    });

    const published = await setPublicationState(
      ctx, store.id, created.id, 'published',
    );
    expect(published.publicationState).toBe('published');

    const archived = await setPublicationState(
      ctx, store.id, created.id, 'archived',
    );
    expect(archived.publicationState).toBe('archived');

    const drafts = await listProducts(ctx, store.id, { state: 'draft' });
    expect(drafts).toHaveLength(0);

    const archivedList = await listProducts(ctx, store.id, {
      state: 'archived',
    });
    expect(archivedList).toHaveLength(1);
  });
});
