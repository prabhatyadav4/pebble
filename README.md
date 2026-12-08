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
