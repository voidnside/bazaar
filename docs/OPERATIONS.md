# Operations

**Status:** living runbook for local development, testing, and the go-live
path. Known production gaps are listed at the bottom.

## Environment variables

| Variable | Purpose | Default (dev) |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://ecom:ecom@127.0.0.1:5433/ecom` |
| `BETTER_AUTH_SECRET` | Signs session/verification tokens (`openssl rand -base64 32`) | required |
| `BETTER_AUTH_URL` | Public origin used in auth links | `http://localhost:3001` |
| `PAYMENT_PROVIDER` | `dev` (simulator) or `stripe` | inferred: stripe when keys exist |
| `STRIPE_SECRET_KEY` | Stripe API key (switches provider to stripe) | unset |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret | unset |
| `DEV_PAYMENT_BASE_URL` | Origin used for dev checkout links | `BETTER_AUTH_URL` |
| `DEV_WEBHOOK_SECRET` | HMAC secret for dev webhooks | `dev-webhook-secret` |
| `RESEND_API_KEY` | Switches email transport to Resend | unset (dev inbox) |
| `EMAIL_FROM` | From-address when using Resend | `orders@example.com` |
| `ORDER_EXPIRY_MINUTES` | Pending-order lifetime before stock release | `30` |
| `ECOM_UPLOAD_DIR` | Media/digital-file directory (local adapter) | `.data/uploads` |
| `S3_ENDPOINT` | S3-compatible endpoint (R2/MinIO/AWS); presence switches the storage adapter | unset (local disk) |
| `S3_BUCKET` | Bucket name | unset |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | Bucket credentials | unset |
| `S3_REGION` | Region (`auto` for R2) | `auto` |
| `S3_FORCE_PATH_STYLE` | `true` for MinIO-style path addressing | `false` |

## Local development

```bash
pnpm install
pnpm db:dev        # embedded PostgreSQL on :5433 (leave running)
pnpm db:migrate    # apply migrations
pnpm dev           # next dev
pnpm seed          # optional: demo account + 3 MVP scenario stores
```

Demo seed (requires the app to be running): `demo@ecom.test` / `demo-pass-123`
with stores `/stores/demo-apparel`, `/stores/demo-specialty`,
`/stores/demo-digital`. The seed aborts if the account already exists; remove
it with:

```sql
DELETE FROM merchant_account WHERE name = 'Demo Goods LLC';
DELETE FROM "user" WHERE email = 'demo@ecom.test';
```

## Testing

```bash
pnpm test          # vitest: unit + integration (own DB on :5434, auto-created)
pnpm build         # required once before E2E
pnpm test:e2e      # Playwright against a fresh ecom_e2e database on :5433
pnpm bench:filters # P-03 JSONB benchmark (writes docs/research/jsonb-benchmark.md)
```

Both test suites need the embedded dev PostgreSQL server running. CI runs the
same sequence (`.github/workflows/ci.yml`); a fast local subset runs on push
via `.githooks/pre-push` (enabled with `git config core.hooksPath .githooks`).

## Migrations

1. Edit `src/db/schema.ts`.
2. `pnpm db:generate` — review the generated SQL in `drizzle/`.
3. `pnpm db:migrate` — applies pending migrations (idempotent).
4. Commit the schema change and the generated migration together.

Never edit an already-applied migration; generate a new one.

## Switching providers

**Stripe (test mode):** set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`,
then point Stripe's webhook endpoint at `POST /api/webhooks/payments` with the
signing secret. The payment connection UI requires the account-link onboarding
flow once Stripe is configured; verify with a test-mode purchase end to end
before considering live keys (MVP Phase 4 acceptance).

**Resend:** set `RESEND_API_KEY` (and `EMAIL_FROM`). Emails are still recorded
in `sent_email` for observability; the `/dev/inbox` page only renders when the
dev transport is active.

## Deployment (Vercel + managed PostgreSQL, ADR 0018)

1. Create a managed PostgreSQL database; run `pnpm db:migrate` against it
   (locally, with `DATABASE_URL` pointing at it).
2. Set env vars above: `DATABASE_URL`, a strong `BETTER_AUTH_SECRET`,
   `BETTER_AUTH_URL=https://<domain>`, plus provider keys.
3. Deploy; the build command is `pnpm build`, start is `pnpm start`
   (Vercel's Next.js integration handles both).
4. Media uploads: set the `S3_*` variables above so the S3 adapter is
   selected (see production gap 1 for the real-credential verification step).

## Backups (ADR 0001 mitigation)

```bash
# Backup
pg_dump "$DATABASE_URL" | gzip > ecom-$(date +%F).sql.gz
# Restore drill (do this on a scratch database, not production)
gunzip -c ecom-YYYY-MM-DD.sql.gz | psql "$DATABASE_URL_RESTORE_TARGET"
```

Run the drill at least once before launch and after any schema-tooling change.
Object storage (uploads) is not in the dump: back the upload directory or the
future bucket separately.

## Incident notes

- **Payment webhooks are safe to replay**: the unique provider event ID makes
  duplicates no-ops; a failed processing attempt returns 500 so the provider
  retries and the event reprocesses. Never mark orders paid from redirects.
- **Stuck pending orders** release stock automatically via the expiry sweep
  (`ORDER_EXPIRY_MINUTES`); force one with `expirePendingOrders()` if needed.
- **Stock anomalies** are guarded: checkout uses `WHERE stock >= qty`, and
  releases happen only on the single `pending → cancelled` transition.

## Known production gaps (before real traffic)

1. **Storage adapter verification**: the S3-compatible adapter
   (`src/modules/media/s3-storage.ts`) is implemented and unit-tested against
   an in-process S3 stub, and the `S3_*` env vars switch adapters at runtime.
   What remains is a live verification pass against a real R2 bucket (create
   the bucket, set the vars, upload/download through the app) — credentials
   required. Until then the local-disk adapter is the default, which does not
   survive Vercel's ephemeral filesystem.
2. **Rate limiter is in-process** (`src/lib/rate-limit.ts`): correct for a
   single instance, ineffective across a serverless/many-instance deployment.
   Move to a shared store (Redis/Upstash) when scaling out.
3. **Stripe and Resend are untested with real credentials** (see provider
   switching above).
