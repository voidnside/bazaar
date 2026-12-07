import { describe, expect, it } from 'vitest';
import {
  categoryWithDescendants,
  getPublishedProduct,
  getStoreBySlug,
  listFilterableDefs,
  listPublishedProducts,
  parseFilters,
  type FilterableDef,
} from '@/modules/storefront/service';
import {
  createProduct,
  setPublicationState,
} from '@/modules/catalog/product-service';
import {
  createAttribute,
  createProductType,
} from '@/modules/catalog/type-service';
import { createCategory } from '@/modules/categories/service';
import { requireMembership } from '@/modules/merchant-accounts/service';
import { makeAccount, makeStore, makeUser } from './fixtures';

async function setup() {
  const user = await makeUser();
  const account = await makeAccount(user.id);
  const store = await makeStore(account.id, 'store-alpha-1');
  const ctx = await requireMembership(user.id, account.id);
  const type = await createProductType(ctx, store.id, 'Goods');
  const storefront = await getStoreBySlug(store.slug);
  return { ctx, store, type, storefront: storefront! };
}

async function makeProduct(
  ctx: Awaited<ReturnType<typeof requireMembership>>,
  storeId: string,
  typeId: string,
  overrides: {
    name: string;
    slug: string;
    state?: 'draft' | 'published' | 'archived';
    values?: Record<string, unknown>;
    categoryId?: string | null;
  },
) {
  const created = await createProduct(ctx, storeId, {
    productTypeId: typeId,
    name: overrides.name,
    slug: overrides.slug,
    values: overrides.values ?? {},
    categoryId: overrides.categoryId ?? null,
  });
  if (overrides.state && overrides.state !== 'draft') {
    await setPublicationState(ctx, storeId, created.id, overrides.state);
  }
  return created;
}

describe('storefront visibility (Phase 3 acceptance)', () => {
  it('returns only published products', async () => {
    const { ctx, store, type, storefront } = await setup();

    await makeProduct(ctx, store.id, type.id, {
      name: 'Draft',
      slug: 'draft-one',
    });
    const live = await makeProduct(ctx, store.id, type.id, {
      name: 'Live',
      slug: 'live-one',
      state: 'published',
    });
    await makeProduct(ctx, store.id, type.id, {
      name: 'Gone',
      slug: 'archived-one',
      state: 'archived',
    });

    const products = await listPublishedProducts(storefront);
    const slugs = products.map((card) => card.product.slug);
    expect(slugs).toEqual(['live-one']);
    expect(products[0]?.product.id).toBe(live.id);
  });

  it('never returns another store’s products or states by slug', async () => {
    const { ctx, store, type } = await setup();

    const draft = await makeProduct(ctx, store.id, type.id, {
      name: 'Secret draft',
      slug: 'secret-draft',
    });

    // Another tenant's storefront.
    const otherUser = await makeUser();
    const otherAccount = await makeAccount(otherUser.id);
    const otherStore = await makeStore(otherAccount.id, 'store-beta-1');
    const otherCtx = await requireMembership(otherUser.id, otherAccount.id);
    const otherType = await createProductType(otherCtx, otherStore.id, 'Other');
    await makeProduct(otherCtx, otherStore.id, otherType.id, {
      name: 'Other product',
      slug: 'other-product',
      state: 'published',
    });

    const otherStorefront = (await getStoreBySlug(otherStore.slug))!;
    const otherProducts = await listPublishedProducts(otherStorefront);
    expect(otherProducts.map((c) => c.product.slug)).toEqual(['other-product']);

    // A published product from store A is invisible under store B's slug.
    await makeProduct(ctx, store.id, type.id, {
      name: 'Alpha only',
      slug: 'alpha-only',
      state: 'published',
    });
    expect(
      await getPublishedProduct(otherStorefront.id, 'alpha-only'),
    ).toBeNull();
    expect(await getPublishedProduct(otherStorefront.id, 'secret-draft')).toBeNull();
    expect(await getPublishedProduct(store.id, 'secret-draft')).toBeNull();
    expect(draft.publicationState).toBe('draft');
  });

  it('returns full detail only for published products in the same store', async () => {
    const { ctx, store, type } = await setup();
    await makeProduct(ctx, store.id, type.id, {
      name: 'Detailed',
      slug: 'detailed-one',
      state: 'published',
    });

    const detail = await getPublishedProduct(store.id, 'detailed-one');
    expect(detail?.product.name).toBe('Detailed');
    expect(detail?.variants.length).toBe(1);
    expect(await getPublishedProduct(store.id, 'nope')).toBeNull();
  });
});

describe('filters use only filterable attributes (Phase 3 acceptance)', () => {
  const defs: FilterableDef[] = [
    {
      id: 'a-color',
      key: 'color',
      label: 'Color',
      dataType: 'select',
      filterable: true,
      archived: false,
      options: [
        { value: 'red', label: 'Red', archived: false },
        { value: 'blue', label: 'Blue', archived: false },
      ],
    },
    {
      id: 'a-notes',
      key: 'notes',
      label: 'Notes',
      dataType: 'text',
      filterable: false,
      archived: false,
    },
    {
      id: 'a-weight',
      key: 'weight',
      label: 'Weight',
      dataType: 'number',
      filterable: true,
      archived: false,
    },
  ];

  it('ignores non-filterable and unknown parameters', () => {
    const filters = parseFilters(defs, {
      'a-notes': 'secret',
      'f_a-notes': 'ignored',
      f_unknown: 'x',
      'f_a-color': 'red',
    });

    expect(filters).toHaveLength(1);
    expect(filters[0]).toMatchObject({ attrId: 'a-color', value: 'red' });
  });

  it('drops malformed values', () => {
    expect(parseFilters(defs, { 'f_a-weight': 'heavy' })).toHaveLength(0);
    expect(parseFilters(defs, { 'f_a-weight': '12' })).toHaveLength(1);
  });

  it('narrows queries with a filterable attribute', async () => {
    const { ctx, store, type, storefront } = await setup();
    const color = await createAttribute(ctx, store.id, type.id, {
      label: 'Color',
      dataType: 'select',
      options: ['Red', 'Blue'],
      filterable: true,
    });
    const notes = await createAttribute(ctx, store.id, type.id, {
      label: 'Notes',
      dataType: 'text',
      filterable: false,
    });

    await makeProduct(ctx, store.id, type.id, {
      name: 'Red shirt',
      slug: 'red-shirt',
      state: 'published',
      values: { [color.id]: 'red', [notes.id]: 'internal note' },
    });
    await makeProduct(ctx, store.id, type.id, {
      name: 'Blue shirt',
      slug: 'blue-shirt',
      state: 'published',
      values: { [color.id]: 'blue', [notes.id]: 'internal note' },
    });

    const filterable = await listFilterableDefs(store.id);
    expect(filterable.map((d) => d.id)).toEqual([color.id]);

    const filters = parseFilters(filterable, { [`f_${color.id}`]: 'red' });
    const red = await listPublishedProducts(storefront, { filters });
    expect(red.map((c) => c.product.slug)).toEqual(['red-shirt']);

    // A param for the non-filterable attribute produces no filter at all.
    const ignored = parseFilters(filterable, { [`f_${notes.id}`]: 'internal note' });
    expect(ignored).toHaveLength(0);
    const all = await listPublishedProducts(storefront, { filters: ignored });
    expect(all).toHaveLength(2);
  });

  it('filters multi-select attributes by containment', async () => {
    const { ctx, store, type, storefront } = await setup();
    const tags = await createAttribute(ctx, store.id, type.id, {
      label: 'Tags',
      dataType: 'multi_select',
      options: ['Eco', 'Sale', 'New'],
      filterable: true,
    });

    await makeProduct(ctx, store.id, type.id, {
      name: 'Tagged A',
      slug: 'tagged-a',
      state: 'published',
      values: { [tags.id]: ['eco', 'sale'] },
    });
    await makeProduct(ctx, store.id, type.id, {
      name: 'Tagged B',
      slug: 'tagged-b',
      state: 'published',
      values: { [tags.id]: ['new'] },
    });

    const filterable = await listFilterableDefs(store.id);
    const filters = parseFilters(filterable, { [`f_${tags.id}`]: ['eco'] });
    const result = await listPublishedProducts(storefront, { filters });
    expect(result.map((c) => c.product.slug)).toEqual(['tagged-a']);
  });
});

describe('categories (ADR 0022)', () => {
  it('includes descendant products but not siblings', async () => {
    const { ctx, store, type, storefront } = await setup();

    const apparel = await createCategory(ctx, store.id, {
      name: 'Apparel',
      slug: 'apparel',
      parentId: null,
    });
    const tops = await createCategory(ctx, store.id, {
      name: 'Tops',
      slug: 'tops',
      parentId: apparel.id,
    });
    const shoes = await createCategory(ctx, store.id, {
      name: 'Shoes',
      slug: 'shoes',
      parentId: null,
    });

    await makeProduct(ctx, store.id, type.id, {
      name: 'In parent',
      slug: 'in-parent',
      state: 'published',
      categoryId: apparel.id,
    });
    await makeProduct(ctx, store.id, type.id, {
      name: 'In child',
      slug: 'in-child',
      state: 'published',
      categoryId: tops.id,
    });
    await makeProduct(ctx, store.id, type.id, {
      name: 'In sibling',
      slug: 'in-sibling',
      state: 'published',
      categoryId: shoes.id,
    });
    await makeProduct(ctx, store.id, type.id, {
      name: 'Uncategorized',
      slug: 'uncategorized',
      state: 'published',
    });

    const { root, ids } = await categoryWithDescendants(store.id, apparel.id);
    expect(root?.slug).toBe('apparel');
    expect(ids).toHaveLength(2); // apparel + tops

    const products = await listPublishedProducts(storefront, {
      categoryIds: ids,
    });
    const slugs = products.map((c) => c.product.slug).sort();
    expect(slugs).toEqual(['in-child', 'in-parent']);

    const missing = await categoryWithDescendants(store.id, 'nonexistent');
    expect(missing.root).toBeNull();
    expect(missing.ids).toHaveLength(0);
  });
});
