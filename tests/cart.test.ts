import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { variant } from '@/db/schema';
import {
  addToCart,
  getCartView,
  removeLine,
  setLineQuantity,
} from '@/modules/cart/service';
import {
  createProduct,
  setPublicationState,
} from '@/modules/catalog/product-service';
import { createProductType } from '@/modules/catalog/type-service';
import {
  setVariantAxes,
  updateVariant,
} from '@/modules/catalog/variant-service';
import { requireMembership } from '@/modules/merchant-accounts/service';
import { makeAccount, makeStore, makeUser } from './fixtures';

async function setup() {
  const user = await makeUser();
  const account = await makeAccount(user.id);
  const store = await makeStore(account.id, 'cart-store-1');
  const ctx = await requireMembership(user.id, account.id);
  const type = await createProductType(ctx, store.id, 'Sellable');
  const product = await createProduct(ctx, store.id, {
    productTypeId: type.id,
    name: 'Thing',
    slug: 'thing',
    values: {},
  });
  await setPublicationState(ctx, store.id, product.id, 'published');

  const [first] = await db
    .select()
    .from(variant)
    .where(eq(variant.productId, product.id));
  await updateVariant(ctx, store.id, first!.id, {
    priceAmount: 1999,
    stock: 5,
  });

  return { ctx, store, product, variant: first! };
}

describe('guest cart revalidation (Phase 3 acceptance)', () => {
  it('adds a purchasable variant and reports it as valid', async () => {
    const { store, variant } = await setup();

    const result = await addToCart(store.id, null, variant.id, 2);
    expect(result.error).toBeNull();

    const view = await getCartView(store.id, result.token);
    expect(view?.lines).toHaveLength(1);
    expect(view?.lines[0]?.issues).toHaveLength(0);
    expect(view?.subtotalAmount).toBe(1999 * 2);
  });

  it('rejects unpublished products and inactive variants', async () => {
    const { ctx, store, product, variant } = await setup();

    await setPublicationState(ctx, store.id, product.id, 'draft');
    const draftResult = await addToCart(store.id, null, variant.id, 1);
    expect(draftResult.error).toBe('This item is no longer available');

    await setPublicationState(ctx, store.id, product.id, 'published');
    await updateVariant(ctx, store.id, variant.id, { active: false });
    const inactiveResult = await addToCart(store.id, null, variant.id, 1);
    expect(inactiveResult.error).toBe('This item is no longer available');
  });

  it('enforces stock when adding', async () => {
    const { ctx, store, variant } = await setup();

    const tooMany = await addToCart(store.id, null, variant.id, 6);
    expect(tooMany.error).toBe('Only 5 left in stock');

    await updateVariant(ctx, store.id, variant.id, { stock: 0 });
    const none = await addToCart(store.id, null, variant.id, 1);
    expect(none.error).toBe('Out of stock');
  });

  it('flags lines when state changes after adding', async () => {
    const { ctx, store, product, variant } = await setup();
    const { token } = await addToCart(store.id, null, variant.id, 2);

    // Price changes after the item was added.
    await updateVariant(ctx, store.id, variant.id, { priceAmount: 2499 });
    let view = await getCartView(store.id, token);
    expect(view?.lines[0]?.issues).toContain('price_changed');
    expect(view?.issueCount).toBe(1);
    // Subtotal reflects the live price.
    expect(view?.subtotalAmount).toBe(2499 * 2);

    // Stock drops below the line quantity.
    await updateVariant(ctx, store.id, variant.id, {
      priceAmount: 1999,
      stock: 1,
    });
    view = await getCartView(store.id, token);
    expect(view?.lines[0]?.issues).toContain('insufficient_stock');

    // Product is unpublished → line is unavailable.
    await setPublicationState(ctx, store.id, product.id, 'archived');
    view = await getCartView(store.id, token);
    expect(view?.lines[0]?.issues).toContain('unavailable');
    expect(view?.subtotalAmount).toBe(0);
  });

  it('clamps quantities to available stock', async () => {
    const { ctx, store, variant } = await setup();
    const { token } = await addToCart(store.id, null, variant.id, 3);

    const [line] = (await getCartView(store.id, token))!.lines;

    await updateVariant(ctx, store.id, variant.id, { stock: 2 });
    await setLineQuantity(store.id, token, line.line.id, 10);

    const view = await getCartView(store.id, token);
    expect(view?.lines[0]?.line.quantity).toBe(2);
  });

  it('removes lines when quantity is zero', async () => {
    const { store, variant } = await setup();
    const { token } = await addToCart(store.id, null, variant.id, 1);
    const [line] = (await getCartView(store.id, token))!.lines;

    await setLineQuantity(store.id, token, line.line.id, 0);
    expect((await getCartView(store.id, token))?.lines).toHaveLength(0);
  });

  it('scopes carts and lines to one store', async () => {
    const { store, variant } = await setup();
    const { token } = await addToCart(store.id, null, variant.id, 1);
    const [line] = (await getCartView(store.id, token))!.lines;

    // Another store cannot see this cart by token.
    const otherUser = await makeUser();
    const otherAccount = await makeAccount(otherUser.id);
    const otherStore = await makeStore(otherAccount.id, 'cart-store-2');

    expect(await getCartView(otherStore.id, token)).toBeNull();

    // And cannot mutate its lines.
    const mutate = await setLineQuantity(
      otherStore.id,
      token,
      line.line.id,
      99,
    );
    expect(mutate.ok).toBe(false);
    expect(await removeLine(otherStore.id, token, line.line.id)).toBe(false);

    const view = await getCartView(store.id, token);
    expect(view?.lines[0]?.line.quantity).toBe(1);
  });

  it('regenerating axes marks cart lines for removed combinations', async () => {
    const { ctx, store, product, variant } = await setup();

    // Add the default variant while it is still sellable.
    const { token, error } = await addToCart(store.id, null, variant.id, 1);
    expect(error).toBeNull();

    // Axes generation retires the default variant.
    await setVariantAxes(ctx, store.id, product.id, [
      { name: 'Size', values: ['S', 'M'] },
    ]);

    const view = await getCartView(store.id, token);
    expect(view?.lines[0]?.issues).toContain('unavailable');
    expect(view?.lines[0]?.variant.combination).toEqual({});
  });
});
