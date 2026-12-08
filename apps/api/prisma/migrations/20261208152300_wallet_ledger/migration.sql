CREATE TYPE "SystemAccount" AS ENUM ('TREASURY', 'ESCROW_POOL', 'FEE_BURN');
CREATE TYPE "LedgerTransactionType" AS ENUM (
    'SIGNUP_GRANT',
    'TRANSFER',
    'ESCROW_RESERVE',
    'ESCROW_RELEASE',
    'ESCROW_REFUND',
    'EARN',
    'FEE_BURN',
    'ADMIN_ADJUST'
);
CREATE TYPE "LedgerBucket" AS ENUM ('AVAILABLE', 'BONUS', 'RESERVED');
CREATE TYPE "LedgerDirection" AS ENUM ('DEBIT', 'CREDIT');
CREATE TYPE "LedgerCounterAccount" AS ENUM ('ISSUANCE_EQUITY');

CREATE TABLE "Wallet" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "systemAccount" "SystemAccount",
    "availableBalance" BIGINT NOT NULL DEFAULT 0,
    "bonusBalance" BIGINT NOT NULL DEFAULT 0,
    "reservedBalance" BIGINT NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Wallet_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Wallet_nonnegative_balances_check" CHECK (
        "availableBalance" >= 0 AND
        "bonusBalance" >= 0 AND
        "reservedBalance" >= 0
    ),
    CONSTRAINT "Wallet_owner_check" CHECK (
        ("userId" IS NOT NULL AND "systemAccount" IS NULL) OR
        ("userId" IS NULL AND "systemAccount" IS NOT NULL)
    )
);

CREATE UNIQUE INDEX "Wallet_userId_key" ON "Wallet"("userId");
CREATE UNIQUE INDEX "Wallet_systemAccount_key" ON "Wallet"("systemAccount");
ALTER TABLE "Wallet"
    ADD CONSTRAINT "Wallet_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "Wallet" ("id", "systemAccount")
VALUES
    ('system_treasury', 'TREASURY'),
    ('system_escrow_pool', 'ESCROW_POOL'),
    ('system_fee_burn', 'FEE_BURN');

INSERT INTO "Wallet" ("id", "userId")
SELECT 'wallet_' || "id", "id"
FROM "User";

CREATE TABLE "LedgerTransaction" (
    "id" TEXT NOT NULL,
    "type" "LedgerTransactionType" NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "referenceType" TEXT,
    "referenceId" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LedgerTransaction_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LedgerTransaction_idempotencyKey_key"
    ON "LedgerTransaction"("idempotencyKey");

CREATE TABLE "LedgerEntry" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "walletId" TEXT,
    "counterAccount" "LedgerCounterAccount",
    "bucket" "LedgerBucket",
    "direction" "LedgerDirection" NOT NULL,
    "amount" BIGINT NOT NULL,
    "balanceAfter" BIGINT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LedgerEntry_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "LedgerEntry_amount_positive_check" CHECK ("amount" > 0),
    CONSTRAINT "LedgerEntry_account_shape_check" CHECK (
        (
            "walletId" IS NOT NULL AND "counterAccount" IS NULL AND
            "bucket" IS NOT NULL AND "balanceAfter" IS NOT NULL
        ) OR (
            "walletId" IS NULL AND "counterAccount" IS NOT NULL AND
            "bucket" IS NULL AND "balanceAfter" IS NULL
        )
    ),
    CONSTRAINT "LedgerEntry_transactionId_fkey"
        FOREIGN KEY ("transactionId") REFERENCES "LedgerTransaction"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "LedgerEntry_walletId_fkey"
        FOREIGN KEY ("walletId") REFERENCES "Wallet"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "LedgerEntry_walletId_bucket_createdAt_idx"
    ON "LedgerEntry"("walletId", "bucket", "createdAt");
CREATE INDEX "LedgerEntry_transactionId_idx"
    ON "LedgerEntry"("transactionId");

CREATE FUNCTION prevent_ledger_entry_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'Ledger entries are append-only';
END;
$$;

CREATE TRIGGER "LedgerEntry_append_only"
BEFORE UPDATE OR DELETE ON "LedgerEntry"
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_entry_mutation();

INSERT INTO "LedgerTransaction" (
    "id",
    "type",
    "idempotencyKey",
    "referenceType",
    "referenceId",
    "metadata"
)
SELECT
    'signup_grant_' || "id",
    'SIGNUP_GRANT',
    'signup-grant:' || "id",
    'USER',
    "id",
    jsonb_build_object('source', 'migration-backfill', 'amount', '500')
FROM "User";

INSERT INTO "LedgerEntry" (
    "id",
    "transactionId",
    "walletId",
    "counterAccount",
    "bucket",
    "direction",
    "amount",
    "balanceAfter"
)
SELECT
    'signup_equity_' || "id",
    'signup_grant_' || "id",
    NULL,
    'ISSUANCE_EQUITY'::"LedgerCounterAccount",
    NULL::"LedgerBucket",
    'DEBIT'::"LedgerDirection",
    500,
    NULL::BIGINT
FROM "User"
UNION ALL
SELECT
    'signup_treasury_credit_' || "id",
    'signup_grant_' || "id",
    'system_treasury',
    NULL::"LedgerCounterAccount",
    'AVAILABLE'::"LedgerBucket",
    'CREDIT'::"LedgerDirection",
    500,
    500
FROM "User"
UNION ALL
SELECT
    'signup_treasury_debit_' || "id",
    'signup_grant_' || "id",
    'system_treasury',
    NULL::"LedgerCounterAccount",
    'AVAILABLE'::"LedgerBucket",
    'DEBIT'::"LedgerDirection",
    500,
    0
FROM "User"
UNION ALL
SELECT
    'signup_user_credit_' || "id",
    'signup_grant_' || "id",
    'wallet_' || "id",
    NULL::"LedgerCounterAccount",
    'BONUS'::"LedgerBucket",
    'CREDIT'::"LedgerDirection",
    500,
    500
FROM "User";
