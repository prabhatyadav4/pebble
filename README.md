# Pebble

Pebble is a pnpm monorepo scaffold for a closed-loop virtual Pebble application. PostgreSQL is the source of truth; Redis is reserved for queues, cache, and rate limits. This scaffold intentionally contains no payment or escrow features.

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
