import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { product } from '@/db/schema';
import {
  AttributeTypeChangeError,
  NotFoundError,
} from '@/modules/catalog/errors';
import {
  addSelectOption,
  createAttribute,
  createProductType,
  listAttributes,
  listProductTypes,
  requireProductType,
  setAttributeArchived,
  setOptionArchived,
  updateAttribute,
} from '@/modules/catalog/type-service';
import {
  createProduct,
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

describe('product types and attributes', () => {
  it('builds a product type from blank without migrations', async () => {
    const { ctx, store } = await setup();

    const type = await createProductType(ctx, store.id, 'T-Shirt');
    expect(type.storeId).toBe(store.id);

    const material = await createAttribute(ctx, store.id, type.id, {
      label: 'Material',
      dataType: 'select',
      options: ['Cotton', 'Polyester'],
    });
    expect(material.key).toBe('material');
    expect(material.dataType).toBe('select');

    const weight = await createAttribute(ctx, store.id, type.id, {
      label: 'Weight',
      dataType: 'number',
      unit: 'kg',
    });
    expect(weight.unit).toBe('kg');

    const defs = await listAttributes(type.id);
    expect(defs).toHaveLength(2);
    const cotton = defs.find((d) => d.id === material.id)?.options ?? [];
    expect(cotton.map((o) => o.value)).toContain('cotton');
  });

  it('generates unique stable keys from labels', async () => {
    const { ctx, store } = await setup();
    const type = await createProductType(ctx, store.id, 'Keys');

    const first = await createAttribute(ctx, store.id, type.id, {
      label: 'Size',
      dataType: 'text',
    });
    const second = await createAttribute(ctx, store.id, type.id, {
      label: 'Size',
      dataType: 'text',
    });

    expect(first.key).toBe('size');
    expect(second.key).toBe('size_2');
  });

  it('renaming a label preserves stored values (ADR 0009)', async () => {
    const { ctx, store } = await setup();
    const type = await createProductType(ctx, store.id, 'Renameable');
    const attr = await createAttribute(ctx, store.id, type.id, {
      label: 'Colour',
      dataType: 'text',
    });

    const created = await createProduct(ctx, store.id, {
      productTypeId: type.id,
      name: 'Widget',
      slug: 'widget-1',
      values: { [attr.id]: 'blue' },
    });

    const renamed = await updateAttribute(ctx, store.id, attr.id, {
      label: 'Primary color',
    });
    expect(renamed.label).toBe('Primary color');
    expect(renamed.key).toBe('colour'); // stable identity untouched

    const [reloaded] = await db
      .select()
      .from(product)
      .where(eq(product.id, created.id));
    expect(reloaded?.values[attr.id]).toBe('blue');
  });

  it('rejects in-place data type changes (ADR 0009)', async () => {
    const { ctx, store } = await setup();
    const type = await createProductType(ctx, store.id, 'Typed');
    const attr = await createAttribute(ctx, store.id, type.id, {
      label: 'Amount',
      dataType: 'number',
    });

    await expect(
      updateAttribute(ctx, store.id, attr.id, { dataType: 'text' }),
    ).rejects.toBeInstanceOf(AttributeTypeChangeError);

    // Same type is fine.
    const ok = await updateAttribute(ctx, store.id, attr.id, {
      dataType: 'number',
      required: true,
    });
    expect(ok.required).toBe(true);
  });

  it('archives instead of deleting', async () => {
    const { ctx, store } = await setup();
    const type = await createProductType(ctx, store.id, 'Archivable');
    const attr = await createAttribute(ctx, store.id, type.id, {
      label: 'Legacy',
      dataType: 'text',
    });

    await setAttributeArchived(ctx, store.id, attr.id, true);
    const defs = await listAttributes(type.id);
    const found = defs.find((d) => d.id === attr.id);
    expect(found).toBeDefined();
    expect(found?.archived).toBe(true);

    await setAttributeArchived(ctx, store.id, attr.id, false);
    const restored = (await listAttributes(type.id)).find(
      (d) => d.id === attr.id,
    );
    expect(restored?.archived).toBe(false);
  });

  it('archives select options rather than removing them', async () => {
    const { ctx, store } = await setup();
    const type = await createProductType(ctx, store.id, 'Options');
    const attr = await createAttribute(ctx, store.id, type.id, {
      label: 'Finish',
      dataType: 'select',
      options: ['Matte'],
    });
    const extra = await addSelectOption(ctx, store.id, attr.id, 'Glossy');

    await setOptionArchived(ctx, store.id, extra.id, true);
    const defs = await listAttributes(type.id);
    const options = defs.find((d) => d.id === attr.id)?.options ?? [];
    expect(options).toHaveLength(2);
    expect(options.find((o) => o.id === extra.id)?.archived).toBe(true);
  });

  it('scopes types to their store', async () => {
    const { ctx, store } = await setup();
    const otherUser = await makeUser();
    const otherAccount = await makeAccount(otherUser.id);
    const otherStore = await makeStore(otherAccount.id);
    const otherCtx = await requireMembership(otherUser.id, otherAccount.id);

    const type = await createProductType(ctx, store.id, 'Private type');

    expect(await listProductTypes(otherCtx, otherStore.id)).toHaveLength(0);
    await expect(
      requireProductType(otherCtx, otherStore.id, type.id),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('rejects duplicate type names in one store', async () => {
    const { ctx, store } = await setup();
    await createProductType(ctx, store.id, 'Duplicate');
    await expect(
      createProductType(ctx, store.id, 'Duplicate'),
    ).rejects.toThrow(/already exists/i);
  });
});

describe('attribute values on products', () => {
  it('rejects invalid custom values server-side', async () => {
    const { ctx, store } = await setup();
    const type = await createProductType(ctx, store.id, 'Validated');
    const size = await createAttribute(ctx, store.id, type.id, {
      label: 'Size',
      dataType: 'select',
      options: ['Small', 'Large'],
    });

    await expect(
      createProduct(ctx, store.id, {
        productTypeId: type.id,
        name: 'Bad',
        slug: 'bad-product',
        values: { [size.id]: 'Huge' },
      }),
    ).rejects.toMatchObject({ name: 'ValidationError' });

    const ok = await createProduct(ctx, store.id, {
      productTypeId: type.id,
      name: 'Good',
      slug: 'good-product',
      values: { [size.id]: 'small' },
    });
    expect(ok.values[size.id]).toBe('small');
  });

  it('keeps values independent between stores', async () => {
    const { ctx, store } = await setup();
    const otherUser = await makeUser();
    const otherAccount = await makeAccount(otherUser.id);
    const otherStore = await makeStore(otherAccount.id);
    const otherCtx = await requireMembership(otherUser.id, otherAccount.id);

    const typeA = await createProductType(ctx, store.id, 'Type A');
    const attrA = await createAttribute(ctx, store.id, typeA.id, {
      label: 'Field A',
      dataType: 'text',
    });

    const typeB = await createProductType(otherCtx, otherStore.id, 'Type B');
    const attrB = await createAttribute(otherCtx, otherStore.id, typeB.id, {
      label: 'Field B',
      dataType: 'text',
    });

    const productA = await createProduct(ctx, store.id, {
      productTypeId: typeA.id,
      name: 'Product A',
      slug: 'product-a',
      values: { [attrA.id]: 'value-a' },
    });

    // Product B cannot reference product A's attribute definitions.
    await expect(
      createProduct(otherCtx, otherStore.id, {
        productTypeId: typeB.id,
        name: 'Product B',
        slug: 'product-b',
        values: { [attrA.id]: 'cross-tenant' },
      }),
    ).rejects.toMatchObject({ name: 'ValidationError' });

    const productB = await createProduct(otherCtx, otherStore.id, {
      productTypeId: typeB.id,
      name: 'Product B',
      slug: 'product-b',
      values: { [attrB.id]: 'value-b' },
    });

    expect(productA.values[attrA.id]).toBe('value-a');
    expect(productB.values[attrB.id]).toBe('value-b');
    expect(productB.values).not.toHaveProperty(attrA.id);
  });
});
