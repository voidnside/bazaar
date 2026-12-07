# ADR 0007: Custom field type set is fixed and general-purpose

- **Status:** Accepted
- **Decision date:** 2026-12-07

## Context

Merchants define their own attribute types. The platform could expose an
unrestricted schema language (nested objects, relations, arbitrary validation)
or a bounded set of well-understood types.

## Decision

Custom fields support exactly these types in v1:

- text
- number with optional unit
- boolean
- single-select
- multi-select
- date

Each type carries its own validation constraints (for example select options,
numeric unit, required/visible/filterable flags). No nested objects, relations,
file-valued attributes, or merchant-authored expression languages.

## Rationale

- The set covers the demonstration scenarios: apparel variants, specialty-goods
  filters, and digital goods.
- A bounded set gives predictable validation, filter semantics, and storage
  shape for JSONB values.
- Every type maps cleanly to a storefront filter and a validation rule.

## Consequences and mitigations

### Costs

- Some merchant needs go unmet (rich text, image attributes, references to
  other products).
- Multi-select filtering needs careful JSONB query design.

### Mitigations

- Add new types additively later; stored values are keyed by stable attribute
  ID, so new types do not disturb existing data.
- Only attributes explicitly marked filterable participate in dynamic facet
  queries.

## Alternatives not selected

### JSON-Schema-like arbitrary types

Delegates the product's core UX to a schema language and makes validation and
filtering merchant-dependent.

### Free-form values with no types

Would break the "strict commerce invariants" principle; filters and validation
would be unreliable.

## Revisit this decision if

- Repeated merchant requests converge on one missing field type.
