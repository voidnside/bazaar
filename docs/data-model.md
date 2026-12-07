# Data model

**Status:** proposed logical schema for PostgreSQL. Conceptual names are stable
decisions; exact column types, indexes, and migration files are an
implementation task.

## Storage rules

- Money is stored as integer minor units (`*_amount` columns) plus an explicit
  currency; never floating point.
- Timestamps are UTC.
- IDs are opaque; never expose row numbers or slugs as primary identity.
- The merchant account is the tenant boundary. Store-scoped rows carry
  `store_id` with a foreign key to `store`, and composite constraints keep
  store-owned rows attached to the correct account where practical.
- Slugs are unique within their scope (store slug globally unique on the
  storefront host; product/category slugs unique per store).
- Custom attribute values are JSONB keyed by stable attribute ID, validated
  against the product type definition on every write.
- Order rows are purchase-time snapshots: name, SKU, price, and custom values
  at purchase never depend on later catalog changes.
- Digital assets live in private object storage; the database stores metadata
  and authorization state, not file bytes.

## Logical tables

### Identity and tenancy

| Table | Meaning |
|---|---|
| `user` | Platform login identity (email, credentials) |
| `merchant_account` | Tenant and payment-connection holder |
| `merchant_membership` | User ↔ account link with role (`owner` in v1) |
| `connected_payment_account` | Stripe Express account reference, status, capabilities |

Constraints: the account creator becomes the `owner` membership. All
authorization resolves through membership, never from a client-supplied ID.

### Store

| Table | Meaning |
|---|---|
| `store` | Store identity: name, slug, status |
| `store_settings` | Branding (logo, colors), currency, flat shipping rate |

Currency is fixed at store creation. One flat shipping rate (or free) per
store; zones are not modeled.

### Catalog

| Table | Meaning |
|---|---|
| `product_type` | Store-owned named type |
| `attribute_definition` | Stable ID, type, label, constraints, required/visible/filterable flags, archived flag |
| `select_option` | Options for single/multi-select attributes; archived rather than deleted |
| `product` | Product within a store, bound to one product type, with `publication_state` (`draft`, `published`, `archived`) |
| `product_value` | JSONB values keyed by attribute ID for one product (or a `values_jsonb` column on `product`) |
| `variant_axis` | Product-level axis definition (e.g. Size) with its ordered values |
| `variant` | Generated or manual combination: SKU, price, active flag (disable ≠ delete), stock for physical, fulfillment mode |
| `category` | Store-owned nested hierarchy for navigation; a product has one primary category in v1 (ADR 0022) |

Notes:

- Attribute type cannot change once used; archive and create new (ADR 0009).
- A product with no axes still has exactly one default variant.
- Disabled variants remain rows; storefront queries only expose active,
  purchasable variants (ADR 0015).
- Stock is an integer on physical variants, updated only through guarded
  transactional operations.

### Media

| Table | Meaning |
|---|---|
| `media_asset` | Object-storage key, visibility (public image / private digital), checksum, size |
| `variant_media` | Links variants to digital assets (one primary file per variant in v1, ADR 0016) |
| `product_image` | Ordered public images on a product |

### Cart and orders

| Table | Meaning |
|---|---|
| `cart` | Store-scoped guest cart; contents revalidated against variant state at checkout |
| `cart_line` | Variant + quantity |
| `order` | Store, currency, state (`pending`, `paid`, `refunded`, `cancelled`), buyer email, shipping address for physical lines, `expires_at` for pending orders |
| `order_line` | Snapshot: product name, variant name, SKU, unit price, quantity, fulfillment mode, fulfillment state |
| `payment` | Provider intent/charge IDs, status, idempotency key, account reference |
| `refund` | Full-refund records in v1, linked to provider refund ID |
| `entitlement` | Paid order line → private digital asset access, with revoked flag |

Fulfillment state on `order_line`:

- Physical: `unfulfilled` → `fulfilled` (optional tracking number).
- Digital: `pending` → `entitled` on verified payment.

### Events and operations

Webhook deliveries are recorded for idempotency:

| Table | Meaning |
|---|---|
| `webhook_event` | Provider event ID (unique), received/processed state, payload, linked order |

Unique provider event ID makes replays no-ops. Payment state transitions
happen only from verified webhook processing.

## Transaction boundaries

- Creating an order: reserve/check stock, snapshot lines, and create the
  pending order in one transaction; payment is a separate step.
- Stock decrement for the last units uses guarded updates
  (`WHERE stock >= quantity`) so concurrent checkouts cannot oversell.
- Marking an order paid: apply the webhook transition, grant digital
  entitlements, and record the event idempotently in one transaction.
- File uploads happen outside database transactions; asset rows are written
  only after storage confirms the object.

## Indexing and query notes

- All store-scoped lists index on `store_id`.
- Filterable-attribute queries use JSONB operators on the values column, only
  for attributes flagged filterable; benchmark at catalog scale before launch
  (P-03).
- Order lookups by buyer email index on `(store_id, buyer_email)` for guest
  order history.

## Migration and schema testing

- Generate migrations from the Drizzle schema and review the generated SQL.
- Test tenant isolation with cross-tenant negative tests per data-access area.
- Test that attribute renaming and archival never change stored value keys.
- Test concurrent checkout against the last unit of stock.
- Test webhook replay: same provider event delivered twice must not duplicate
  paid transitions or entitlements.
