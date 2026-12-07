# Product brief

**Status:** accepted product definition for v1; post-launch revisits are
tracked in [DECISIONS.md](DECISIONS.md).

## Vision

Give independent merchants a hosted place to run multiple stores and customize
each store's catalog without needing a developer for every product category.
The platform should provide a dependable commerce core while allowing merchants
to define the product information their shoppers need.

The goal is broad support for **catalog-driven physical and digital goods**,
not literally every business model. Services, subscriptions, and marketplace
selling are outside the initial scope.

## Users

### Merchant

A merchant creates an account, manages one or more stores, builds each store's
catalog, connects payments, and handles orders.

### Shopper

A shopper discovers products through a store's storefront, filters by the
attributes that store exposes, checks out, and receives the appropriate
fulfillment.

### Platform operator

The operator runs the hosted platform and is responsible for availability,
security, and platform-level support. The operator is not the seller of record
for every store.

## Merchant experience

1. Create a merchant account.
2. Create one or more stores, each with a name, slug, and basic branding.
3. Connect a payment account once for the merchant account.
4. For each store, create product types from blank and define custom fields.
5. Add products, optional variant axes, prices, and physical stock or digital
   files.
6. Preview and publish the storefront.
7. Review orders and fulfill physical and digital order lines.

The merchant dashboard should make it clear which store is currently selected.
Store-level data must never be exposed across stores or merchant accounts.

## Shopper experience

1. Visit a store-specific URL.
2. Browse categories and products.
3. Use filters configured from that store's filterable attributes.
4. Add products or variants to a cart.
5. Pay through the merchant's connected account.
6. Receive digital access after payment confirmation, or wait for the merchant
   to fulfill the physical order.

Checkout is guest by default with optional account creation after purchase;
shipping is address collection plus a flat rate with manual fulfillment; one
currency per store with merchant-responsible tax. See
[DECISIONS.md](DECISIONS.md) for the underlying decisions.

## V1 capabilities

### Merchant account and stores

- A merchant account can manage multiple stores.
- Each store has its own storefront, branding, catalog, and orders.
- A store uses a platform URL slug in v1.
- The account creator is the initial owner. The data model should allow
  membership and roles to be expanded later.

### Configurable catalog

- Product types are created from blank; there are no built-in starter templates
  in v1.
- A product type defines reusable descriptive fields for products in one store.
- Supported custom field types: text, number with optional unit, boolean,
  single-select, multi-select, and date.
- Merchants can mark fields required, visible on the storefront, or filterable.
- Variant axes are defined per product, independently of product-type fields.
- Every sellable variant has its own SKU and price. Physical variants also have
  their own stock quantity.
- A simple, non-variable product is represented internally by one default
  variant.

### Storefront and fulfillment

- Storefront customization is limited to basics such as store name, logo, and
  colors.
- Physical and digital products have distinct fulfillment paths.
- Mixed carts and orders are supported at the order-line level.
- Digital files are private and become available only after payment is
  confirmed.
- Physical orders can be reviewed and manually marked fulfilled.

### Payments

- Each merchant account connects one payment account shared by its stores.
- Orders retain the originating store identity for reporting and reconciliation.
- Payment confirmation is based on verified provider callbacks, not a
  client-side success redirect.

## Non-goals for v1

- Self-hosted installation
- Custom domains or a drag-and-drop page builder
- Subscription billing or service bookings
- Marketplace-held funds or platform-managed payouts
- Per-store payment-account overrides
- DRM, license-key distribution, and automated digital rights management
- Automated tax calculation, shipping labels, or carrier integrations
- Catalog templates
- Staff invitations and a full permission-management UI

## Product principles

1. **Flexible product information, strict commerce invariants.** Custom fields
   must not turn price, SKU, stock, payment, or fulfillment into unvalidated
   arbitrary data.
2. **Store independence.** Stores under one merchant account may represent
   different brands and product categories.
3. **Server is authoritative.** Tenant access, product validation, prices,
   inventory, payment state, and download access are checked server-side.
4. **Safe evolution.** Changing a catalog definition must not silently corrupt
   existing products or historical orders.
5. **Start focused.** Build a strong physical-and-digital goods flow before
   expanding to other commerce models.

## Success criteria

- A merchant can build two stores with different product types and manage them
  from the same account.
- A product type can be defined without code changes or database migrations.
- Buyers can filter products using fields configured by the merchant.
- Variant-level prices and physical stock remain correct through concurrent
  checkout attempts.
- Replayed payment notifications cannot duplicate payment effects or digital
  entitlements.
- A user from one merchant account cannot read or modify another account's
  stores, catalog, orders, or files.
