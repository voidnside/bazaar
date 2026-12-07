# ADR 0008: Variant axes are defined per product, not by the product type

- **Status:** Accepted
- **Decision date:** 2026-12-07

## Context

Variant axes (Size, Color) could be declared on the product type so every
product of that type shares the same options, or declared on each product
individually.

## Decision

Each product defines its own variant axes independently of its product type.
The product type governs descriptive custom fields; axes and generated variants
are product-level. A product with no axes still has exactly one default
variant.

## Rationale

- Products of the same type often need different structures (a t-shirt with
  size and color, a gift card with no options).
- Keeps descriptive schema and sellable structure decoupled, matching the
  confirmed decision D-08.

## Consequences and mitigations

### Costs

- The storefront and filters must handle products with different axis
  structures within one type.
- Axis validation and combination generation run per product, not once per
  type.

### Mitigations

- Validate axes and combinations on write against product-level rules.
- Keep the default-variant rule so cart, pricing, and order logic always have
  one sellable unit.

## Alternatives not selected

### Type-level option sets (Shopify-style options)

Simpler consistency across a type, but forces every product of a type into the
same option structure, which conflicts with D-08.

## Revisit this decision if

- Merchants want consistent option sets enforced across a product type, or
  storefront filtering by axes becomes hard to express.
