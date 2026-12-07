# ADR 0006: Product types are created from blank; no starter templates

- **Status:** Accepted
- **Decision date:** 2026-12-07

## Context

Merchants could be offered built-in product-type templates (apparel, digital
goods, etc.) to speed setup, or could start from a blank product type and
define every field themselves.

## Decision

Product types are created from a blank slate. There are no built-in catalog
templates in v1. Merchants define the product type name and its typed attribute
definitions directly.

## Rationale

- Configurability from blank is the central product challenge; templates would
  only be sugar over the same primitives.
- Templates imply opinions about fields, variants, and filters that can hide
  how the model actually works.
- The demonstration scenarios are test cases, not shipped templates.

## Consequences and mitigations

### Costs

- Blank-slate onboarding is more intimidating than picking a template.
- Merchants must understand required/visible/filterable flags before products
  look right on the storefront.

### Mitigations

- Design strong empty states and inline guidance in the product-type editor.
- Ship demo stores internally to validate the from-blank flow.

## Alternatives not selected

### Starter templates

Deferred to post-MVP (see [MVP.md](../MVP.md)). Templates can later be
expressed as preset attribute definitions without changing the model.

## Revisit this decision if

- Onboarding research shows merchants abandon the blank product-type editor.
