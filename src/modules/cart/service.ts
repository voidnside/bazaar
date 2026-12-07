import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { cart, cartLine, product, variant } from '@/db/schema';

/**
 * Guest cart (Phase 3): rows in Postgres identified by an httpOnly cookie
 * token, scoped to one store. Every read revalidates lines against current
 * product and variant state (MVP Phase 3 acceptance).
 */

export const cartCookieName = (storeId: string) => `cart_${storeId}`;

export type CartIssue = 'unavailable' | 'insufficient_stock' | 'price_changed';

export type CartLineView = {
  line: typeof cartLine.$inferSelect;
  variant: typeof variant.$inferSelect;
  product: typeof product.$inferSelect;
  issues: CartIssue[];
};

export type CartView = {
  token: string;
  lines: CartLineView[];
  subtotalAmount: number;
  issueCount: number;
};

async function findCart(storeId: string, token: string) {
  const [row] = await db
    .select()
    .from(cart)
    .where(and(eq(cart.storeId, storeId), eq(cart.token, token)))
    .limit(1);
  return row ?? null;
}

/** Find the caller's cart or create an empty one. Returns whether created. */
export async function getOrCreateCart(storeId: string, token: string | null) {
  if (token) {
    const existing = await findCart(storeId, token);
    if (existing) return { cart: existing, token, created: false };
  }

  const newToken = randomUUID();
  const [created] = await db
    .insert(cart)
    .values({ id: randomUUID(), storeId, token: newToken })
    .returning();
  if (!created) throw new Error('Failed to create cart');
  return { cart: created, token: newToken, created: true };
}

export type AddToCartResult = { token: string; error?: null } | { token: string; error: string };

/** Add a purchasable variant to the cart with server-side stock checks. */
export async function addToCart(
  storeId: string,
  token: string | null,
  variantId: string,
  quantity: number,
): Promise<AddToCartResult> {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) {
    const { token: t } = await getOrCreateCart(storeId, token);
    return { token: t, error: 'Quantity must be between 1 and 999' };
  }

  const [row] = await db
    .select({ variant, product })
    .from(variant)
    .innerJoin(product, eq(variant.productId, product.id))
    .where(and(eq(variant.id, variantId), eq(variant.storeId, storeId)))
    .limit(1);

  const { cart: activeCart, token: cartToken } = await getOrCreateCart(
    storeId,
    token,
  );

  if (
    !row ||
    !row.variant.active ||
    row.product.publicationState !== 'published'
  ) {
    return { token: cartToken, error: 'This item is no longer available' };
  }

  if (
    row.variant.fulfillmentMode === 'physical' &&
    row.variant.stock !== null
  ) {
    if (row.variant.stock <= 0) {
      return { token: cartToken, error: 'Out of stock' };
    }
    if (quantity > row.variant.stock) {
      return {
        token: cartToken,
        error: `Only ${row.variant.stock} left in stock`,
      };
    }
  }

  const [existing] = await db
    .select()
    .from(cartLine)
    .where(
      and(
        eq(cartLine.cartId, activeCart.id),
        eq(cartLine.variantId, variantId),
      ),
    )
    .limit(1);

  if (existing) {
    let nextQuantity = existing.quantity + quantity;
    if (
      row.variant.fulfillmentMode === 'physical' &&
      row.variant.stock !== null
    ) {
      nextQuantity = Math.min(nextQuantity, row.variant.stock);
    }
    await db
      .update(cartLine)
      .set({ quantity: nextQuantity, updatedAt: new Date() })
      .where(eq(cartLine.id, existing.id));
  } else {
    await db.insert(cartLine).values({
      id: randomUUID(),
      cartId: activeCart.id,
      variantId,
      quantity,
      addedPriceAmount: row.variant.priceAmount,
    });
  }

  return { token: cartToken, error: null };
}

/**
 * The cart with every line revalidated against current product/variant
 * state: availability, stock, and price changes are reported as issues.
 */
export async function getCartView(
  storeId: string,
  token: string | null,
): Promise<CartView | null> {
  if (!token) return null;
  const activeCart = await findCart(storeId, token);
  if (!activeCart) return null;

  const rows = await db
    .select({ line: cartLine, variant, product })
    .from(cartLine)
    .innerJoin(variant, eq(cartLine.variantId, variant.id))
    .innerJoin(product, eq(variant.productId, product.id))
    .where(eq(cartLine.cartId, activeCart.id));

  const lines: CartLineView[] = rows.map((row) => {
    const issues: CartIssue[] = [];

    if (
      !row.variant.active ||
      row.product.publicationState !== 'published'
    ) {
      issues.push('unavailable');
    } else if (
      row.variant.fulfillmentMode === 'physical' &&
      row.variant.stock !== null &&
      row.line.quantity > row.variant.stock
    ) {
      issues.push(row.variant.stock <= 0 ? 'unavailable' : 'insufficient_stock');
    }

    if (row.line.addedPriceAmount !== row.variant.priceAmount) {
      issues.push('price_changed');
    }

    return {
      line: row.line,
      variant: row.variant,
      product: row.product,
      issues,
    };
  });

  const subtotalAmount = lines
    .filter((entry) => !entry.issues.includes('unavailable'))
    .reduce(
      (sum, entry) => sum + entry.variant.priceAmount * entry.line.quantity,
      0,
    );

  return {
    token: activeCart.token,
    lines,
    subtotalAmount,
    issueCount: lines.filter((entry) => entry.issues.length > 0).length,
  };
}

async function requireLine(
  storeId: string,
  token: string | null,
  lineId: string,
) {
  if (!token) return null;
  const [row] = await db
    .select({ line: cartLine, cart })
    .from(cartLine)
    .innerJoin(cart, eq(cartLine.cartId, cart.id))
    .where(eq(cartLine.id, lineId))
    .limit(1);
  if (!row || row.cart.storeId !== storeId || row.cart.token !== token) {
    return null;
  }
  return row.line;
}

/** Set a line quantity; 0 removes the line. Stock is clamped server-side. */
export async function setLineQuantity(
  storeId: string,
  token: string | null,
  lineId: string,
  quantity: number,
): Promise<{ ok: boolean; error?: string }> {
  const line = await requireLine(storeId, token, lineId);
  if (!line) return { ok: false, error: 'Cart line not found' };

  if (quantity <= 0) {
    await db.delete(cartLine).where(eq(cartLine.id, lineId));
    return { ok: true };
  }
  if (!Number.isInteger(quantity) || quantity > 999) {
    return { ok: false, error: 'Quantity must be between 1 and 999' };
  }

  const [variantRow] = await db
    .select()
    .from(variant)
    .where(eq(variant.id, line.variantId))
    .limit(1);

  let finalQuantity = quantity;
  if (
    variantRow?.fulfillmentMode === 'physical' &&
    variantRow.stock !== null
  ) {
    finalQuantity = Math.min(quantity, variantRow.stock);
  }

  await db
    .update(cartLine)
    .set({ quantity: finalQuantity, updatedAt: new Date() })
    .where(eq(cartLine.id, lineId));

  return { ok: true };
}

export async function removeLine(
  storeId: string,
  token: string | null,
  lineId: string,
): Promise<boolean> {
  const line = await requireLine(storeId, token, lineId);
  if (!line) return false;
  await db.delete(cartLine).where(eq(cartLine.id, lineId));
  return true;
}
