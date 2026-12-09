# Pebble

Pebble is a pnpm monorepo for a closed-loop, virtual Pebble application. Pebbles are not purchasable with real money and cannot be cashed out. PostgreSQL is the source of truth; Redis is reserved for queues, cache, and rate limits.

## Requirements

- Node.js 22 or newer
- Corepack (included with Node.js) and pnpm
- Docker Desktop with Compose

## Local setup

Run these commands from the repository root in PowerShell:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
corepack pnpm install
docker compose up -d
corepack pnpm db:generate
corepack pnpm db:migrate
corepack pnpm db:seed
corepack pnpm dev
```

The default Compose startup runs PostgreSQL and Redis. MinIO is opt-in:
`docker compose --profile storage up -d minio`. Inspection proof uploads and
private image access require MinIO; without it those operations return
`503 Service Unavailable`, while unrelated API routes such as authentication
remain available.

For an existing `.env`, merge any new keys from `.env.example` without replacing
your local values. `ACCESS_TOKEN_SECRET` must be at least 32 characters; the
example value is for local development only.

The web app is available at <http://localhost:5173>. The API listens at <http://localhost:3000>.

## Authentication

- `POST /auth/register` and `POST /auth/login`
- `POST /auth/refresh` and `POST /auth/logout`
- `GET /auth/me` (Bearer access token)
- `POST /auth/pin`, `POST /auth/pin/change`, and `POST /auth/pin/verify`

Access tokens are short-lived and held in web-app memory. Refresh tokens rotate
in a `Secure`, `HttpOnly`, `SameSite=Lax` cookie; only their SHA-256 hashes are
stored in PostgreSQL. Passwords and transaction PINs use Argon2id.
Registration requires a password of at least 6 characters. The profile page
groups account details, transaction PIN setup/change, and sign-out. The
forgot-password page is UI-only: no reset email is sent until email delivery
and a secure reset-token flow are implemented.

## Wallet and ledger

- Registration creates a wallet and credits a 500-Pebble signup grant in the
  same database transaction. An issuance-equity counter-entry funds Treasury
  within that balanced transaction; it is not a wallet and has no balance.
- `GET /wallet` requires a bearer access token. BigInt balances are returned as
  decimal strings; the denomination breakdown covers available plus bonus
  Pebbles, while reserved Pebbles are shown separately.
- The internal ledger service locks wallet rows by ascending wallet ID and
  writes balanced, idempotent postings. `SPENDABLE` debits consume bonus before
  available balance. Bonus Pebbles are spendable but not withdrawable.
- System wallets (TREASURY, ESCROW_POOL, FEE_BURN) are created by `db:seed`.
  The seed is idempotent. Run `corepack pnpm db:reconcile` to recompute wallet
  balances from entries and check that each ledger transaction balances.

## Game rewards

- `GET /rewards` returns game reward totals and today’s UTC allowance.
  `POST /rewards/activities/:gameId/start` creates a short-lived game round;
  `POST /rewards/activities/:gameId/claim` submits its completed result and
  requires an `Idempotency-Key` header.
- Memory Match, Pebble Catch, Pattern Tap, and Pebble Sort each award 10 bonus
  Pebbles for a completed round, up to 500 Pebbles per user per UTC day.
  The API validates the server-issued round and result, checks the cap while
  wallet rows are locked, and records each award as a balanced EARN ledger
  transaction. Client-provided amounts are never accepted.
- Round checks and minimum durations are basic abuse controls, not tamper-proof
  anti-cheat. Use authoritative gameplay/timing before production-scale rewards.
- Apply the new Prisma migration with `corepack pnpm db:migrate`. Invitation
  and share rewards are not part of this phase.

## Transfers and contacts

- `POST /transfers` requires an `Idempotency-Key` header and the transaction
  PIN in the request body. It rejects self-payments and checks sufficient funds
  and the sender's UTC-day limit in the same wallet-locked database transaction.
- `DAILY_SEND_LIMIT_PEBBLES` defaults to 100,000. Transfer retry keys are scoped
  to the sender; reusing a key with different payment details is rejected.
- `GET/PATCH /profile`, `GET /users/search?username=...`, and
  `GET /users/public/:publicId` expose limited public profile details.
  `publicId` values are random, generated at registration, and backfilled by
  migration for existing accounts.
- `GET/POST /contacts` plus `PATCH/DELETE /contacts/:id` manage saved users.
  `GET/POST /payment-requests`, `POST /payment-requests/:id/accept`, and
  `POST /payment-requests/:id/decline`
  support incoming and outgoing requests. Accepting a request requires a PIN,
  an idempotency key, and the same send-limit and ledger checks as a transfer.
- `GET /transactions` uses a descending cursor and supports type, status,
  date-range, and counterparty filters. Only posted ledger transactions appear;
  their status is `COMPLETED`.
- `GET /notifications` and `PATCH /notifications/:id/read` provide in-app
  notifications. Payment entries and their notifications are committed
  atomically.
- A receive QR encodes only the public `https://<app>/pay/<publicId>` link.
  Camera scanning requires a secure browser context (HTTPS, or localhost);
  manual public-ID entry is also available.

Set `PUBLIC_APP_URL` to the canonical HTTPS app URL in deployments. The
`.env.example` localhost values are development defaults and should not be used
as production origins.

## Escrows

- `POST /escrows` reserves Pebbles atomically and requires an `Idempotency-Key`
  header plus the buyer's transaction PIN. `GET /escrows` lists the signed-in
  user's buyer and seller escrows; `GET /escrows/:id` returns its timeline.
- `POST /escrows/:id/cancel`, `/deliver`, and `/confirm` are authenticated,
  idempotent actions. Scheduled escrows release automatically; HANDOVER and
  INSPECTION escrows refund if the seller misses the delivery deadline.
  INSPECTION escrows release after the inspection window unless the buyer
  confirms earlier with a PIN.
- Legal transitions are centralized in the escrow state machine, and each
  transition writes an `EscrowEvent`. Dispute state transitions and internal
  resolution methods are present for Phase 6, but dispute APIs and arbitration
  are not exposed yet.
- Reservation debits the buyer's spendable balance and credits the
  `ESCROW_POOL` reserved bucket. The buyer's displayed reserved amount is
  derived from their active escrow records; it is not duplicated as ledger
  value. On release, the stored fee quote is deducted from the seller's payout
  and credited to `FEE_BURN`. Fees use `ESCROW_FEE_BPS` (default 100, or 1%)
  rounded up to whole Pebbles and `ESCROW_FEE_MIN_PEBBLES` (default 1). Split
  resolution rounds the buyer's refund down to whole Pebbles; the seller gets
  the remainder before their fee is deducted.
- `ESCROW_CANCELLATION_CUTOFF_MINUTES` defaults to 1440 (24 hours) and
  `ESCROW_INSPECTION_WINDOW_MINUTES` defaults to 2880 (48 hours).
  `ESCROW_SWEEP_INTERVAL_MS` defaults to 60000. BullMQ delayed jobs handle
  scheduled releases, missed delivery deadlines, and inspection-window
  releases; a repeatable sweep recovers work missed while a worker is offline.
  The worker runs in the API process and can be restarted with it.
- To exercise short timers locally, use one-minute values for cancellation and
  inspection windows, set `ESCROW_SWEEP_INTERVAL_MS=60000`, and create
  scheduled dates or delivery deadlines about one minute ahead. For a missed
  delivery, the escrow refunds; there is no separate `EXPIRED` transition in
  this phase. `corepack pnpm db:reconcile` also reports issued Pebbles versus
  all wallet balances, including escrow pool and burned balances.

## Handover and inspection

- HANDOVER credentials are generated on escrow creation and returned only in
  that response to the buyer. The QR contains an escrow link and a random
  one-time token; the separate six-digit PIN is shown to the buyer. Only
  Argon2id hashes are stored. The seller verifies either value at
  `POST /escrows/:id/handover/verify`; five failed attempts lock verification
  for 15 minutes. A successful verification records delivery and release
  together in the ledger transaction.
- `HANDOVER_TOKEN_TTL_MINUTES` defaults to 60. Replayed escrow creation
  responses do not reveal the original credentials again.
- When an INSPECTION escrow is marked delivered, the buyer receives an
  in-app notification. The buyer must be signed in to issue and consume the
  expiring, single-use inspection link. `GET /escrows/:id/inspection` returns
  private, two-minute signed image URLs and records each proof view.
- Sellers may upload up to five JPEG, PNG, or WebP images, up to 5 MB each.
  The API decodes and re-encodes each image to remove metadata, then stores it
  in the private MinIO/S3 bucket. Sellers can set a hashed offline code;
  buyers can verify it, approve with a PIN, or reject with a reason to open a
  dispute.
- Set `MINIO_ENDPOINT`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, and
  `MINIO_BUCKET`; local defaults are in `.env.example`. `PUBLIC_APP_URL` must
  use HTTPS in deployments (localhost is allowed for development).

## Frontend and upcoming modules

- The web app includes signed-in routes for the wallet, transfers, contacts,
  escrows, notifications, rewards, personal card, and dispute workflows. The
  public card route is `/p/:username`; the admin dispute queue is
  `/admin/disputes`.
- Shared Zod contracts and typed web clients define the upcoming public-card,
  rewards, dispute, and admin-dispute APIs. Until those backend modules exist,
  their pages show explicit unavailable/error states and do not use mock
  balances or report simulated success.
- The planned contracts are `GET /public/cards/:username`, `GET /rewards`,
  `POST /rewards/activities/:id/claim`, `GET /disputes`,
  `GET /disputes/:id`, `POST /disputes/:id/messages`,
  `POST /disputes/:id/proposals`, and
  `POST /disputes/:id/proposals/:proposalId/respond`. Admin review uses
  `GET /admin/disputes`, `GET /admin/disputes/:id`, and
  `POST /admin/disputes/:id/resolve`. Reward claims, proposal responses, and
  admin resolutions send an `Idempotency-Key`.
- The admin route check is a presentation safeguard only. The API must enforce
  the ADMIN role independently before the admin screens can perform any
  privileged action.

## Verify the API

In another PowerShell window:

```powershell
Invoke-RestMethod http://localhost:3000/health
```

Expected response:

```json
{
  "status": "ok"
}
```

## Useful commands

```powershell
corepack pnpm test
corepack pnpm lint
corepack pnpm build
corepack pnpm format:check
docker compose down
```

`docker compose down` stops the local services without removing their data volumes. Add `-v` only when you intend to delete local database and object-storage data.
