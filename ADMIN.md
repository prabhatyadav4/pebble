# Pebble Admin and Handover Notes

Last updated: 2026-12-09

This file is a project handover: it summarizes implemented work, current gaps,
important safety rules, and the commands used to run and verify Pebble. The
repository `README.md` remains the detailed setup and API reference.

## What has been built

### Platform and design

- pnpm monorepo with `apps/web` (React, Vite, TypeScript), `apps/api`
  (NestJS, TypeScript), and `packages/shared` (shared types and Zod schemas).
- PostgreSQL with Prisma is the source of truth. Redis is used for rate limits
  and background jobs. MinIO is the optional private store for inspection
  images.
- Grayscale Pebble design system with Fraunces and DM Sans, reusable pebble
  icon/amount components, sketch-style controls, responsive navigation, and a
  `/design` review page.
- Homepage and feature illustrations are stored as optimized transparent
  WebP assets and placed in the related sections.

### Accounts and security

- Register, login, refresh, logout, current-user, and transaction-PIN flows.
- Passwords and PINs are Argon2id hashes. Refresh tokens are rotated and stored
  as hashes. Access tokens are short-lived; access tokens remain in web-app
  memory.
- PIN verification locks after five failed attempts for 15 minutes.
- Profile page includes account details, PIN setup/change, and sign-out.
- Password visibility controls are available on sign-in and registration.
  Registration currently requires at least six characters.
- Forgot-password is a UI-only page. There is no password-reset token flow or
  email delivery.

### Wallet, ledger, and payments

- Wallets contain available and bonus Pebbles; balances are integer `BigInt`
  values in PostgreSQL.
- Registration grants 500 bonus Pebbles through the double-entry ledger.
- Transfers, contacts, payment requests, transaction history, notifications,
  receive QR, and scan/manual-pay screens are present.
- Money-moving operations use idempotency and database transactions. The
  ledger locks wallet rows in a consistent order, records balanced postings,
  and keeps ledger entries append-only.
- Pebble denominations are display-only. Bonus Pebbles are spendable in-app
  but cannot be withdrawn.

### Escrow and verification

- Scheduled, handover, and inspection escrow flows, state transitions, audit
  events, fees, and ledger-backed reserve/release/refund behavior.
- Handover uses a one-time token and PIN; secrets are hashed and verification
  has attempt lockout.
- Inspection supports expiring single-use links, seller evidence uploads,
  private signed image access, audit records, an offline code, buyer approval,
  and rejection into the dispute state.
- MinIO is optional in Compose. Without working object storage, inspection
  image operations should fail explicitly with `503`; unrelated API routes
  should still start. The configured MinIO image has previously failed to
  pull in this environment.

### Game rewards

- Memory Match, Pebble Catch, Pattern Tap, and Pebble Sort are playable from
  the Earn Pebbles page.
- A completed round awards 10 bonus Pebbles, up to 500 per user per UTC day.
- The API issues short-lived rounds, validates submitted results and minimum
  duration, requires an `Idempotency-Key` for claims, locks wallets while
  enforcing the cap, and posts each award through the EARN double-entry
  ledger. Reward claims are append-only.
- The rewards Prisma migration
  (`apps/api/prisma/migrations/20261209160000_rewards_games`) was applied to
  local PostgreSQL on 2026-12-09. Prisma then prompted for another migration;
  that prompt was stopped without creating one. Review any schema drift before
  accepting future generated migrations.

## Incomplete or not production-ready

- **Apply and exercise migrations:** the current game-rewards migration is
  pending locally. Live reward claims and full database-backed game flows have
  not been tested.
- **Disputes and admin:** the UI screens and some internal escrow dispute
  transitions exist, but dispute APIs, negotiation/arbitration workflows, and
  admin resolution APIs are not complete. A hidden/admin-only UI route is not
  authorization; the API must enforce the ADMIN role on every privileged
  endpoint.
- **Cards:** personal/public card screens exist, but the public-card backend
  endpoint is still outstanding.
- **Other rewards:** invite-code and share rewards are not implemented.
- **Password reset:** email delivery and a secure reset-token API are not
  implemented.
- **Game anti-cheat:** current checks are basic abuse controls, not
  tamper-proof. Game challenges are delivered to the browser and browser
  behavior can be modified. Add authoritative gameplay/timing before relying
  on rewards at production scale.
- **End-to-end and deployment hardening:** run integration tests against
  PostgreSQL, Redis, and MinIO; configure production secrets, HTTPS, storage,
  backups, monitoring, and operational limits before deployment.
- Some older text in `README.md` still groups rewards with upcoming APIs. The
  game-reward API is now implemented in code; this handover records its current
  migration and anti-cheat limitations.

## Important rules to preserve

1. Pebbles are virtual only. Never add real-money purchases, cash-out, or a
   real payment gateway.
2. PostgreSQL/Prisma is authoritative. Redis is not a balance store.
3. Keep all Pebble amounts as integer `BigInt`; never use floating-point
   arithmetic for money.
4. Never change wallet balances directly. Post balanced debit/credit entries
   through `LedgerService` inside a database transaction.
5. Ledger entries and reward claims are append-only. Do not edit or delete
   them to correct balances; use a new compensating ledger transaction.
6. Every money-moving endpoint needs an `Idempotency-Key`, row locks in a
   consistent order, and Zod validation.
7. Keep PINs, passwords, refresh tokens, and one-time credentials out of logs
   and responses after their one-time display. Passwords and PINs are not
   retrievable from their hashes; never try to query plaintext passwords.
8. Never overwrite an existing `.env` with `.env.example`. The example values
   are for local development and must not be used in production.
9. Do not use `docker compose down -v` unless you intend to delete local
   PostgreSQL, Redis, and MinIO volumes.

## Local start and stop

Run these commands from the repository root in PowerShell. Ensure Docker
Desktop is running first.

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
corepack pnpm install
docker compose up -d
corepack pnpm db:generate
corepack pnpm db:migrate
corepack pnpm db:seed
corepack pnpm dev
```

The root `corepack pnpm dev` command builds the shared package and starts the
API and web app together. Use it instead of starting duplicate npm/Vite
servers. Web: <http://localhost:5173>. API: <http://localhost:3000>. Keep the
web app on port 5173; Vite is configured to fail rather than silently choose
another port.

To enable image storage locally, in another PowerShell window run:

```powershell
docker compose --profile storage up -d minio
```

MinIO's API is on port 9000 and its console is on port 9001. Storage may remain
unavailable if the configured image cannot be pulled.

Stop only the containers while preserving local data:

```powershell
docker compose down
```

## Useful checks and maintenance

```powershell
# API health (expected: {"status":"ok"})
Invoke-RestMethod http://localhost:3000/health

# Full automated tests, lint, build, and formatting check
corepack pnpm test
corepack pnpm lint
corepack pnpm build
corepack pnpm format:check

# Recompute wallet balances from ledger entries and check accounting
corepack pnpm db:reconcile

# Inspect local service state and logs
docker compose ps
docker compose logs -f postgres redis
```

If PostgreSQL or Redis is unavailable, the API may not be able to serve its
database-backed or rate-limited routes. If inspection storage is unavailable,
authentication and other unrelated endpoints should still work.

## Recent verification snapshot

- Full workspace tests: 89 API tests and 20 web tests passed.
- Workspace build passed. Vite reports an existing large-chunk warning.
- Lint passed with one existing Fast Refresh warning in
  `apps/web/src/auth/AuthContext.tsx`.
- Targeted formatting checks passed for the changed source, test, and README
  files.
- Prisma client generation succeeded after adding game models.
- The game migration was applied and the rewards tables were confirmed in
  PostgreSQL. A signed-in game claim has not yet been verified end to end.
