# ADR 0017: Publication states with grandfathering and a publish gate

- **Status:** Accepted
- **Decision date:** 2026-12-07

## Context

Products need publication states, and product types evolve after products
exist. Adding a required field to an in-use type can either break live stores
(products suddenly invalid) or block merchants from working (edits refused
until everything is backfilled).

## Decision

- Products move through `draft` → `published` → `archived`; only published
  products appear on the storefront.
- Required-field validation gates **creation and the publish transition**: a
  product missing a required value cannot be created as published or moved to
  published.
- Editing is never blocked by a newly added required field, in any state.
- Adding a required field to an in-use product type **grandfathers** existing
  products: nothing is auto-unpublished. Already-published products missing the
  value stay live but are flagged as incomplete in the merchant dashboard.
- Archived products are hidden from the storefront and cannot be purchased;
  their history remains intact.

## Rationale

- Never silently break a live store (safe-evolution principle).
- Never block a merchant's unrelated edits.
- The publish transition is the natural validation chokepoint.

## Consequences and mitigations

### Costs

- A live product can display a missing required attribute (the storefront must
  render absence gracefully).
- The dashboard needs an "incomplete" indicator so merchants notice.

### Mitigations

- Surface incomplete published products prominently with a direct fix link.
- Validate on every write what is already present; never write invalid values.
- Storefront templates treat missing optional/required values as absent fields,
  not errors.

## Alternatives not selected

### Strict: auto-unpublish on missing required value

Data stays valid but a merchant's innocent type edit can take a live store
offline.

### Block all edits until backfilled

Forces data quality but prevents unrelated fixes and is actively hostile when
a product needs any other edit.

## Revisit this decision if

- Merchants want a strict mode, or incomplete live products cause support load.
