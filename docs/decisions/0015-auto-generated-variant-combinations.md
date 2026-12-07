# ADR 0015: Variant combinations are auto-generated and disableable

- **Status:** Accepted
- **Decision date:** 2026-12-07

## Context

Once a product defines axes such as Size and Color, the purchasable
combinations can be generated automatically, created manually one by one, or
generated and only removable by deletion.

## Decision

- Defining axes auto-generates the full cross-product of combinations, behind
  a confirmation step and a variant cap (initial target: 200 combinations per
  product).
- Individual combinations can be **disabled**: they remain stored, but are not
  purchasable and are hidden from the storefront.
- Merchants can add an outlier combination manually that the axes did not
  generate.
- Disabled or generated variants are never deleted if they carry order history;
  variant rows preserve purchase-time meaning.

## Rationale

- Size × color grids are the common case; manual entry does not scale.
- Disabling beats deleting: merchants routinely sell out of or discontinue one
  combination while the row is still referenced by past orders.
- A cap prevents accidental thousands of rows from a typo.

## Consequences and mitigations

### Costs

- The cap can block legitimately large grids and needs an escape hatch.
- Storefront, cart, and filter queries must consistently exclude disabled
  variants.

### Mitigations

- Show the count before confirming generation; allow raising the cap
  deliberately.
- Centralize "purchasable variant" queries so disabled state is enforced in one
  place, with tests.

## Alternatives not selected

### Manual variant creation only

Full control but unusable for realistic option grids.

### Generate and delete

Simpler state, but deletion conflicts with order-history preservation and with
the archival posture of ADR 0009.

## Revisit this decision if

- Merchants need thousands of combinations per product, or require import-driven
  variant creation.
