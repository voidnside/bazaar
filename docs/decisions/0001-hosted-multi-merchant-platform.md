# ADR 0001: Hosted multi-merchant platform, not self-hosted v1

- **Status:** Accepted
- **Decision date:** 2026-12-07

## Context

Bazaar could be delivered as software merchants install themselves or as a hosted
service where a platform operator runs one deployment for many merchants. The
platform operator is not the seller of record for every store.

## Decision

Ship v1 as a hosted multi-merchant SaaS. One deployment serves many merchant
accounts. Merchants create an account and use the product without managing
infrastructure. Self-hosted installation is explicitly out of scope for v1.

## Rationale

- Merchants can start without operating servers, databases, or TLS.
- Upgrades, backups, and security patches are applied centrally.
- Tenant isolation and payment connections are easier to enforce in one
  controlled environment.

## Consequences and mitigations

### Costs

- The platform operator owns availability, backups, and incident response for
  every merchant's data.
- No offline, air-gapped, or customer-controlled deployments in v1.
- Merchant data lives on platform infrastructure, which becomes a liability and
  a support surface.

### Mitigations

- Treat the merchant account as the tenant boundary and test cross-tenant
  access explicitly (see [ARCHITECTURE.md](../ARCHITECTURE.md)).
- Plan database backups and restore testing before launch.
- Keep domain modules deployment-agnostic so a self-hosted packaging effort
  remains possible later.

## Alternatives not selected

### Self-hosted installation

Distribution, version skew, database migrations, and payment configuration
would all become customer responsibilities. It remains a post-v1 option only if
demand appears.

## Revisit this decision if

- Enterprise or regulated customers require customer-managed infrastructure.
- Operational cost or incident burden makes the hosted model unsustainable.
