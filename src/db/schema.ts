import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

/**
 * Logical schema for Phase 1 (merchant accounts and stores).
 * See docs/data-model.md for storage rules:
 * - IDs are opaque text.
 * - Timestamps are UTC (timestamptz).
 * - Store-scoped rows carry store_id; tenant rows carry account scoping.
 */

// --- better-auth core tables ---------------------------------------------

export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const session = pgTable(
  'session',
  {
    id: text('id').primaryKey(),
    token: text('token').notNull().unique(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('session_token_idx').on(t.token)],
);

export const account = pgTable(
  'account',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
    scope: text('scope'),
    password: text('password'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('account_provider_account_idx').on(t.providerId, t.accountId)],
);

export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// --- Tenancy ---------------------------------------------------------------

export const merchantAccount = pgTable('merchant_account', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const merchantMembership = pgTable(
  'merchant_membership',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accountId: text('account_id')
      .notNull()
      .references(() => merchantAccount.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('owner'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('membership_user_account_idx').on(t.userId, t.accountId)],
);

// --- Stores ----------------------------------------------------------------

export const store = pgTable(
  'store',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => merchantAccount.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    // One currency per store, fixed at creation (ADR 0013).
    currency: varchar('currency', { length: 3 }).notNull().default('USD'),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('store_account_slug_idx').on(t.accountId, t.slug)],
);

export const storeSettings = pgTable('store_settings', {
  storeId: text('store_id')
    .primaryKey()
    .references(() => store.id, { onDelete: 'cascade' }),
  logoUrl: text('logo_url'),
  colorPrimary: text('color_primary').notNull().default('#111827'),
  colorAccent: text('color_accent').notNull().default('#2563eb'),
  // Flat shipping rate in integer minor units; 0 = free (ADR 0012).
  shippingAmount: integer('shipping_amount').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// --- Catalog (Phase 2) ------------------------------------------------------

export const productType = pgTable(
  'product_type',
  {
    id: text('id').primaryKey(),
    storeId: text('store_id')
      .notNull()
      .references(() => store.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('product_type_store_name_idx').on(t.storeId, t.name)],
);

/**
 * Merchant-defined attribute. `key` is the stable identity used in product
 * values; `label` is presentation and renameable without touching data
 * (ADR 0009). `dataType` can never change once used.
 */
export const attributeDefinition = pgTable(
  'attribute_definition',
  {
    id: text('id').primaryKey(),
    productTypeId: text('product_type_id')
      .notNull()
      .references(() => productType.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    label: text('label').notNull(),
    dataType: text('data_type').notNull(), // text | number | boolean | select | multi_select | date
    unit: text('unit'),
    required: boolean('required').notNull().default(false),
    visible: boolean('visible').notNull().default(true),
    filterable: boolean('filterable').notNull().default(false),
    archived: boolean('archived').notNull().default(false),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('attribute_type_key_idx').on(t.productTypeId, t.key),
    index('attribute_type_position_idx').on(t.productTypeId, t.position),
  ],
);

export const selectOption = pgTable(
  'select_option',
  {
    id: text('id').primaryKey(),
    attributeId: text('attribute_id')
      .notNull()
      .references(() => attributeDefinition.id, { onDelete: 'cascade' }),
    // Stable value key; label is presentation (ADR 0009).
    value: text('value').notNull(),
    label: text('label').notNull(),
    archived: boolean('archived').notNull().default(false),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('select_option_attr_value_idx').on(t.attributeId, t.value)],
);

export const product = pgTable(
  'product',
  {
    id: text('id').primaryKey(),
    storeId: text('store_id')
      .notNull()
      .references(() => store.id, { onDelete: 'cascade' }),
    productTypeId: text('product_type_id')
      .notNull()
      .references(() => productType.id, { onDelete: 'restrict' }),
    // One primary category in v1 (ADR 0022); nullable = uncategorized.
    categoryId: text('category_id').references(() => category.id, {
      onDelete: 'set null',
    }),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    description: text('description'),
    publicationState: text('publication_state').notNull().default('draft'), // draft | published | archived
    // Custom values keyed by stable attribute ID (P-03); validated on write.
    values: jsonb('values').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('product_store_slug_idx').on(t.storeId, t.slug),
    index('product_store_state_idx').on(t.storeId, t.publicationState),
  ],
);

// --- Storefront (Phase 3) ------------------------------------------------------

/** Nested category tree, bounded depth (ADR 0022). */
export const category = pgTable(
  'category',
  {
    id: text('id').primaryKey(),
    storeId: text('store_id')
      .notNull()
      .references(() => store.id, { onDelete: 'cascade' }),
    parentId: text('parent_id').references((): AnyPgColumn => category.id, {
      onDelete: 'cascade',
    }),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('category_store_slug_idx').on(t.storeId, t.slug)],
);

/** Guest cart, identified by an httpOnly cookie token (Phase 3). */
export const cart = pgTable(
  'cart',
  {
    id: text('id').primaryKey(),
    storeId: text('store_id')
      .notNull()
      .references(() => store.id, { onDelete: 'cascade' }),
    token: text('token').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('cart_store_token_idx').on(t.storeId, t.token)],
);

export const cartLine = pgTable(
  'cart_line',
  {
    id: text('id').primaryKey(),
    cartId: text('cart_id')
      .notNull()
      .references(() => cart.id, { onDelete: 'cascade' }),
    variantId: text('variant_id')
      .notNull()
      .references(() => variant.id, { onDelete: 'cascade' }),
    quantity: integer('quantity').notNull().default(1),
    // Price observed when added; used to surface price changes on revalidation.
    addedPriceAmount: integer('added_price_amount').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('cart_line_cart_variant_idx').on(t.cartId, t.variantId)],
);

export const variantAxis = pgTable(
  'variant_axis',
  {
    id: text('id').primaryKey(),
    productId: text('product_id')
      .notNull()
      .references(() => product.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    // Ordered axis values, e.g. ["S","M","L"] (ADR 0015 generates combinations).
    values: jsonb('values').$type<string[]>().notNull().default([]),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('variant_axis_product_name_idx').on(t.productId, t.name)],
);

export const variant = pgTable(
  'variant',
  {
    id: text('id').primaryKey(),
    productId: text('product_id')
      .notNull()
      .references(() => product.id, { onDelete: 'cascade' }),
    // Denormalized for per-store SKU uniqueness and scoped queries.
    storeId: text('store_id')
      .notNull()
      .references(() => store.id, { onDelete: 'cascade' }),
    sku: text('sku').notNull(),
    // Axis name -> value; {} is the default variant of a non-variable product.
    combination: jsonb('combination').$type<Record<string, string>>().notNull().default({}),
    // Integer minor units of the store currency (ADR 0013).
    priceAmount: integer('price_amount').notNull().default(0),
    fulfillmentMode: text('fulfillment_mode').notNull().default('physical'), // physical | digital
    stock: integer('stock'),
    // Disabled combinations stay rows but are not purchasable (ADR 0015).
    active: boolean('active').notNull().default(true),
    // generated = created from axes; manual = merchant-added outlier (D-015).
    // Regeneration only ever deactivates generated rows.
    source: text('source').notNull().default('generated'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('variant_store_sku_idx').on(t.storeId, t.sku),
    index('variant_product_active_idx').on(t.productId, t.active),
  ],
);

// --- Media (Phase 2, local-disk adapter; ADR 0018) ---------------------------

export const mediaAsset = pgTable(
  'media_asset',
  {
    id: text('id').primaryKey(),
    storeId: text('store_id')
      .notNull()
      .references(() => store.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(), // image | digital_file
    storageKey: text('storage_key').notNull(),
    mimeType: text('mime_type').notNull(),
    byteSize: integer('byte_size').notNull(),
    originalName: text('original_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('media_asset_key_idx').on(t.storageKey)],
);

export const productImage = pgTable(
  'product_image',
  {
    id: text('id').primaryKey(),
    productId: text('product_id')
      .notNull()
      .references(() => product.id, { onDelete: 'cascade' }),
    assetId: text('asset_id')
      .notNull()
      .references(() => mediaAsset.id, { onDelete: 'cascade' }),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('product_image_asset_idx').on(t.assetId)],
);

export const variantFile = pgTable(
  'variant_file',
  {
    variantId: text('variant_id')
      .primaryKey()
      .references(() => variant.id, { onDelete: 'cascade' }),
    assetId: text('asset_id')
      .notNull()
      .references(() => mediaAsset.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
);

// --- Payments and orders (Phase 4) ----------------------------------------------

/** One Express account per merchant account (ADR 0004, ADR 0014). */
export const connectedPaymentAccount = pgTable(
  'connected_payment_account',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => merchantAccount.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(), // stripe | dev
    providerAccountId: text('provider_account_id').notNull(),
    status: text('status').notNull().default('pending'), // pending | active
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('payment_account_provider_idx').on(t.provider, t.providerAccountId),
    uniqueIndex('payment_account_account_idx').on(t.accountId),
  ],
);

export const order = pgTable(
  'order',
  {
    id: text('id').primaryKey(),
    storeId: text('store_id')
      .notNull()
      .references(() => store.id, { onDelete: 'cascade' }),
    // Public reference for status URLs; never expose raw IDs.
    token: text('token').notNull().unique(),
    state: text('state').notNull().default('pending'), // pending | paid | cancelled | refunded
    currency: varchar('currency', { length: 3 }).notNull(),
    buyerEmail: text('buyer_email'),
    // Shipping (physical lines only); snapshot of checkout input.
    shippingName: text('shipping_name'),
    shippingLine1: text('shipping_line1'),
    shippingLine2: text('shipping_line2'),
    shippingCity: text('shipping_city'),
    shippingPostalCode: text('shipping_postal_code'),
    shippingCountry: text('shipping_country'),
    subtotalAmount: integer('subtotal_amount').notNull().default(0),
    shippingAmount: integer('shipping_amount').notNull().default(0),
    totalAmount: integer('total_amount').notNull().default(0),
    // D-021: pending orders expire and release stock.
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('order_store_state_idx').on(t.storeId, t.state),
    index('order_expiry_idx').on(t.state, t.expiresAt),
  ],
);

/** Immutable purchase-time snapshot (checkout-flow.md §2). */
export const orderLine = pgTable(
  'order_line',
  {
    id: text('id').primaryKey(),
    orderId: text('order_id')
      .notNull()
      .references(() => order.id, { onDelete: 'cascade' }),
    variantId: text('variant_id').references(() => variant.id, {
      onDelete: 'set null',
    }),
    productName: text('product_name').notNull(),
    variantLabel: text('variant_label').notNull().default(''),
    sku: text('sku').notNull(),
    quantity: integer('quantity').notNull(),
    unitPriceAmount: integer('unit_price_amount').notNull(),
    fulfillmentMode: text('fulfillment_mode').notNull().default('physical'),
    // physical: unfulfilled | fulfilled; digital: pending | entitled
    fulfillmentState: text('fulfillment_state').notNull().default('pending'),
    trackingNumber: text('tracking_number'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
);

export const payment = pgTable(
  'payment',
  {
    id: text('id').primaryKey(),
    orderId: text('order_id')
      .notNull()
      .references(() => order.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    checkoutSessionId: text('checkout_session_id').unique(),
    status: text('status').notNull().default('created'), // created | succeeded | failed
    amount: integer('amount').notNull(),
    currency: varchar('currency', { length: 3 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
);

/** Provider webhook deliveries; unique event ID makes replays no-ops. */
export const webhookEvent = pgTable(
  'webhook_event',
  {
    id: text('id').primaryKey(),
    provider: text('provider').notNull(),
    eventId: text('event_id').notNull(),
    type: text('type').notNull(),
    orderId: text('order_id').references(() => order.id, { onDelete: 'set null' }),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
  },
  (t) => [uniqueIndex('webhook_event_provider_idx').on(t.provider, t.eventId)],
);

/** Paid access to a private digital asset (granted on paid transition). */
export const entitlement = pgTable(
  'entitlement',
  {
    id: text('id').primaryKey(),
    orderLineId: text('order_line_id')
      .notNull()
      .references(() => orderLine.id, { onDelete: 'cascade' }),
    assetId: text('asset_id')
      .notNull()
      .references(() => mediaAsset.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (t) => [uniqueIndex('entitlement_line_asset_idx').on(t.orderLineId, t.assetId)],
);

export type User = typeof user.$inferSelect;
export type MerchantAccount = typeof merchantAccount.$inferSelect;
export type MerchantMembership = typeof merchantMembership.$inferSelect;
export type Store = typeof store.$inferSelect;
export type StoreSettings = typeof storeSettings.$inferSelect;
export type ProductType = typeof productType.$inferSelect;
export type AttributeDefinition = typeof attributeDefinition.$inferSelect;
export type SelectOption = typeof selectOption.$inferSelect;
export type Product = typeof product.$inferSelect;
export type Category = typeof category.$inferSelect;
export type Cart = typeof cart.$inferSelect;
export type CartLine = typeof cartLine.$inferSelect;
export type VariantAxis = typeof variantAxis.$inferSelect;
export type Variant = typeof variant.$inferSelect;
export type MediaAsset = typeof mediaAsset.$inferSelect;
export type ConnectedPaymentAccount = typeof connectedPaymentAccount.$inferSelect;
export type Order = typeof order.$inferSelect;
export type OrderLine = typeof orderLine.$inferSelect;
export type Payment = typeof payment.$inferSelect;
export type WebhookEvent = typeof webhookEvent.$inferSelect;
export type Entitlement = typeof entitlement.$inferSelect;

/** Outbound transactional email; the dev transport records rows here. */
export const sentEmail = pgTable('sent_email', {
  id: text('id').primaryKey(),
  provider: text('provider').notNull(),
  recipient: text('recipient').notNull(),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type SentEmail = typeof sentEmail.$inferSelect;
