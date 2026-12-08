# Pebble

Pebble is a pnpm monorepo scaffold for a closed-loop virtual Pebble application. PostgreSQL is the source of truth; Redis is reserved for queues, cache, and rate limits. This scaffold intentionally contains no payment or escrow features.

## Requirements

- Node.js 22 or newer
- Corepack (included with Node.js) and pnpm
- Docker Desktop with Compose

## Local setup

Run these commands from the repository root in PowerShell:

```powershell
Copy-Item .env.example .env
corepack pnpm install
docker compose up -d
corepack pnpm db:generate
corepack pnpm db:migrate
corepack pnpm dev
```

The web app is available at <http://localhost:5173>. The API listens at <http://localhost:3000>.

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
