You are helping me build "Pebble", a closed-loop escrow payment web app. This is a college major project that must be architected for future production scale.

PRODUCT

- Currency: Pebble (symbol: oval pebble icon). Virtual only. NO buying Pebbles with real money, NO cashing out. Never add real payment gateways.
- Features: Pay Later (scheduled, handover QR/PIN, inspection by secure link with image or code), Wallet with main + bonus balance, transaction history, contacts, scan and pay, coin denominations 1000/500/100/50/10/5/1 (display only), earn Pebbles (invite code, game, share), digital card with a public profile page, admin dispute panel.
- Design: hand-drawn, artistic, grayscale (ink #222, pencil #666, shade #ebebe8, paper #fafaf8). Fonts: Fraunces for headings and numbers, DM Sans for body. Wobbly double-line borders, soft 3D gray pebble icon.

ARCHITECTURE RULES (non-negotiable)

1. Modular monolith. Monorepo: /apps/web (React+Vite+TS), /apps/api (NestJS+TS), /packages/shared (types, zod schemas).
2. PostgreSQL is the only source of truth. Prisma for schema and migrations. Redis only for queues, cache, rate limits.
3. All money amounts are integers stored as BigInt (Pebbles, no decimals). Never use floats.
4. Double-entry ledger: every movement is a debit and a credit. Ledger entries are append-only (never updated or deleted). Wallet balances must be verifiable from entries.
5. Every money-moving endpoint requires an Idempotency-Key header and uses a DB transaction with row locks (SELECT ... FOR UPDATE) in a consistent order to avoid deadlocks.
6. DB constraints: CHECK (balance >= 0), unique idempotency keys, foreign keys everywhere.
7. PINs and one-time tokens are stored hashed (argon2), single-use, expiring.
8. Escrow is a strict state machine. Illegal transitions throw. Every transition writes an audit row.
9. Validate all input with zod. Rate-limit auth and money endpoints.
10. Write tests for ledger, escrow transitions and anything involving money before moving on.
11. Keep modules decoupled: auth, wallet, ledger, transfers, escrow, verification, disputes, rewards, cards, notifications, admin.

WORKING STYLE

- Work only on the phase I give you. Do not build ahead.
- Before coding, list the files you will create or change and any assumptions. After coding, list what to run to verify and what is not done.
- Prefer small, readable code with comments on money-critical logic. Ask me if a requirement is ambiguous instead of guessing.
