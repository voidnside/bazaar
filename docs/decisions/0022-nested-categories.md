# ADR 0022: Categories are a nested hierarchy per store

- **Status:** Accepted
- **Decision date:** 2026-12-07

## Context

The product brief has shoppers browsing categories. Categories could be a flat
list, a nested hierarchy, or omitted entirely in favor of attribute filters.

## Decision

Each store owns a **nested** category hierarchy (parent/child, with a bounded
depth) used for storefront navigation and product placement. A product belongs
to one primary category in v1. Filtering by merchant-defined attributes remains
the mechanism for cross-cutting facets (ADR 0007).

## Rationale

- Matches the shopper flow in the product brief ("browse categories and
  products").
- Nesting supports realistic store navigation (Apparel > Tops) without a
  faceted-navigation system.
- Attribute filters already cover cross-cutting selection; categories handle
  hierarchy.

## Consequences and mitigations

### Costs

- Nesting adds move/rename/delete edge cases and slug uniqueness per level.
- One primary category per product is a constraint some merchants will outgrow.

### Mitigations

- Store category tree scoped to the store with parent foreign keys; forbid
  cycles by validating moves.
- Allow multiple categories later without changing product identity.

## Alternatives not selected

### Flat category list

Simpler, but real catalogs commonly need one level of grouping.

### No categories in v1

Would cut Phase 3 scope, but leaves the storefront with no browsable structure
besides filters.

## Revisit this decision if

- Merchants need products in multiple categories or deeper trees.
