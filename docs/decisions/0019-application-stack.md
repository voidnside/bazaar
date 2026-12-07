# ADR 0019: Application stack — Next.js, TypeScript, PostgreSQL, Drizzle, Zod

- **Status:** Accepted
- **Decision date:** 2026-12-07

## Context

The stack proposal (P-01) was informed by the Bookwise and Stockroom projects
but remained provisional until confirmed before implementation. The platform
needs one web application serving both merchant administration and public
storefronts.

## Decision

- **Web application:** Next.js App Router
- **Language:** TypeScript in strict mode
- **Database:** PostgreSQL
- **Database layer:** Drizzle
- **Validation:** Zod for forms, API inputs, and custom attribute values
- **Tests:** Vitest with PostgreSQL integration tests

One application deployment; no monorepo and no separate admin/storefront apps
for v1.

## Rationale

- Familiar stack from existing projects, reducing ramp-up.
- PostgreSQL suits relational commerce data plus JSONB custom values.
- Zod shares validation between client forms and the server authority.
- Drizzle keeps schema close to SQL and generates migrations.

## Consequences and mitigations

### Costs

- Drizzle is younger than some alternatives; complex queries may need raw SQL.
- Strict-mode TypeScript adds up-front friction.

### Mitigations

- Review generated migration SQL before applying it.
- Keep raw SQL in the catalog/filter module where JSONB queries demand it.

## Alternatives not selected

### Prisma

More mature tooling and codegen, but a heavier client and a different query
style than the referenced projects.

## Revisit this decision if

- Drizzle blocks a required query or migration pattern repeatedly.
