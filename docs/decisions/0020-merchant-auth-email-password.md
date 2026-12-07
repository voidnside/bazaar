# ADR 0020: Merchant authentication is email and password

- **Status:** Accepted
- **Decision date:** 2026-12-07

## Context

Phase 1 requires sign up, sign in, and sign out for merchants. Authentication
could be email plus password, passwordless magic links, or both. Customer
checkout identity is already decided separately (ADR 0011: guest checkout with
optional accounts).

## Decision

Merchants sign in with email and password, using an established auth library
(Auth.js or equivalent) rather than hand-rolled credential handling. Email
verification and standard password reset are part of Phase 1. Merchant
authentication is entirely separate from the lightweight customer-account
system.

## Rationale

- Familiar, expected flow for a merchant dashboard.
- Independent of email deliverability for every login event.
- A maintained library carries hashing, session, and reset-flow security.

## Consequences and mitigations

### Costs

- Password storage, reset, and account-takeover support burden.
- A second identity system alongside customer accounts.

### Mitigations

- Never handle credential storage directly; rely on the library's hashing and
  session management.
- Rate-limit login and reset endpoints; require email verification before store
  creation.

## Alternatives not selected

### Magic link only

No passwords, but every login depends on email delivery; poor fit for a
dashboard merchants use daily.

## Revisit this decision if

- Password support cost outweighs benefit, or SSO/OAuth becomes a requirement.
