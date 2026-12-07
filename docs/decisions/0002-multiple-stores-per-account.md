# ADR 0002: One merchant account manages multiple stores

- **Status:** Accepted
- **Decision date:** 2026-12-07

## Context

A merchant may run more than one brand or storefront. The platform could force
one login per store, or let a single account own several stores. The account is
also the tenant boundary for payments and authorization.

## Decision

A merchant account owns any number of stores. The dashboard has an explicit
active-store context, and the account creator is the owner. Membership records
exist in the data model so staff roles can be added later without changing
store ownership.

## Rationale

- One login and one dashboard manage distinct storefronts.
- The connected payment account is attached once per merchant account
  (see [ADR 0004](0004-shared-payment-account-per-merchant.md)).
- Authorization is resolved from authenticated membership, never from a
  client-supplied store ID alone.

## Consequences and mitigations

### Costs

- Every merchant-facing query and mutation must resolve and enforce the active
  store; a scoping mistake can expose several stores at once.
- The active-store switcher can cause operators to edit the wrong store.

### Mitigations

- Resolve active account and store server-side from membership.
- Show the active store persistently in the dashboard chrome.
- Add cross-tenant negative tests for every data-access area.

## Alternatives not selected

### One account per store

Separate logins per store multiply onboarding friction and make the shared
payment connection (D-04) impossible without account linking.

### Platform-level organization hierarchy

An organization layer above accounts is premature before staff roles exist.

## Revisit this decision if

- Merchants need separate credentials per store.
- Staff roles require a richer hierarchy than account → membership → store.
