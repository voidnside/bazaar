# MVP plan

**Status:** proposed delivery sequence; scope decisions are recorded in
[DECISIONS.md](DECISIONS.md) and checkout state transitions in
[checkout-flow.md](checkout-flow.md).

This plan is a proposed sequence, not a commitment to a specific release date.
Each phase should produce a usable vertical slice and tests for its invariants.

## Phase 1 — Merchant accounts and stores

### Scope

- Sign up, sign in, and sign out.
- Create a merchant account with the creator as owner.
- Create multiple stores under the account.
- Switch the active store in the merchant dashboard.
- Configure store name, slug, logo, and colors.
- Enforce account and store scoping on all reads and writes.

### Acceptance

- One account can create and switch between at least two stores.
- Each store has a distinct public slug and settings.
- Requests cannot access a store outside the authenticated merchant account.

## Phase 2 — Configurable catalog

### Scope

- Create product types from blank.
- Add and edit typed attribute definitions.
- Configure required, visible, and filterable behavior.
- Create products with validated custom values.
- Define per-product variant axes and purchasable variants.
- Assign SKU and price to every sellable variant; assign stock to physical
  variants.
- Upload product images and private digital assets.
- Support draft, published, and archived product states.

### Acceptance

- A product type can be built without code or schema migrations.
- Invalid custom values are rejected server-side.
- Renaming a field preserves its values.
- Incompatible type changes cannot silently reinterpret existing data.
- Products from different stores use independent product types and values.

## Phase 3 — Public storefront

### Scope

- Public store landing and product/category pages by slug.
- Render custom attributes according to their definitions.
- Filter by explicitly filterable attributes.
- Show available variants, prices, stock state, and digital/physical
  fulfillment expectations.
- Add purchasable variants to a cart.

### Acceptance

- Storefront queries cannot return unpublished products or another store's
  products.
- Filters use only attributes configured as filterable.
- Cart contents are revalidated against current product and variant state
  before checkout.

## Phase 4 — Checkout and payment

### Scope

- Connect one Express payment account to the merchant account as direct
  charges; the connected account is merchant of record.
- Use it for checkouts from the account's stores.
- Collect a shipping address and the store's flat shipping rate for orders
  with physical lines.
- Create orders with immutable line-item snapshots.
- Handle signed, retryable, idempotent payment webhooks.
- Support physical and digital products in the same cart.

### Acceptance

- A client redirect cannot mark an order paid.
- Replayed provider events do not duplicate paid transitions or entitlements.
- The order records the store that originated the purchase.
- Test-mode payment flow works end to end before live payment credentials are
  considered.

## Phase 5 — Fulfillment

### Scope

- Reserve or decrement physical stock safely during checkout.
- Let the merchant view physical order details and manually mark items
  fulfilled.
- Grant paid customers access to private digital downloads.
- Track fulfillment at the order-line level.

### Acceptance

- Concurrent attempts cannot oversell the last physical unit.
- Digital files cannot be fetched without a valid paid entitlement.
- A mixed order can have digital lines available while physical lines remain
  unfulfilled.

## Initial demonstration scenarios

Use deliberately different catalogs to prove the configurability:

1. **Apparel store:** Size and Color variants, each with distinct SKU, price,
   and stock.
2. **Specialty goods store:** merchant-defined numeric, select, and boolean
   attributes exposed as storefront filters.
3. **Digital goods store:** a paid product that unlocks a private file after
   payment confirmation.

These can be separate stores under one merchant account or separate demo
accounts. They are test scenarios, not built-in catalog templates.

## Deferred until after MVP

- Custom domains and page/theme builder
- Starter product-type templates
- Staff invitations and fine-grained roles
- Per-store payment-account overrides
- Tax automation, shipping labels, carrier integrations
- Subscriptions, services, license keys, and DRM
- CSV catalog migration and integrations with Stockroom
