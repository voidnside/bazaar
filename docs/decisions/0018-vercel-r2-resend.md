# ADR 0018: Vercel, Cloudflare R2, and Resend as infrastructure providers

- **Status:** Accepted
- **Decision date:** 2026-12-07

## Context

The platform needs hosting, object storage for public product media and
private digital assets, and transactional email. Candidates were evaluated for
fit with the leading stack proposal (Next.js App Router, TypeScript,
PostgreSQL).

## Decision

- **Hosting:** Vercel for the Next.js application.
- **Storage:** Cloudflare R2, S3-compatible. Product images are public; digital
  assets are private and served only through authorized, expiring URLs.
- **Email:** Resend (with React Email templates) for transactional email:
  verification, order confirmation, fulfillment, and download links.
- Storage and email access go through adapter interfaces so providers can be
  swapped without touching domain code.

## Rationale

- Vercel is the native deployment target for Next.js App Router.
- R2 has no egress fees, which matters for public product media and download
  traffic, and its S3 compatibility keeps the storage API standard.
- Resend is simple, template-friendly, and sufficient for MVP transactional
  volume.

## Consequences and mitigations

### Costs

- Vercel's execution model constrains long-running or background work (webhook
  processing, bulk jobs must be fast or deferred).
- R2 ties operational practice to Cloudflare (mitigated by S3 compatibility).
- Resend deliverability at scale is unproven for this project.

### Mitigations

- Keep webhook handlers idempotent and short; queue anything longer.
- Hide storage behind a port; use standard S3 APIs and credentials.
- Verify email deliverability in staging with real inboxes before launch.

## Alternatives not selected

### Railway or Fly (app + Postgres on one bill)

More infra control and longer-running processes, but more operational surface
than the MVP needs.

### AWS S3 + Postmark

Battle-tested, but heavier setup; Postmark remains the fallback if Resend
deliverability disappoints.

## Revisit this decision if

- Background processing outgrows serverless limits.
- Email deliverability or storage costs become a problem.
