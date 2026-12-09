CREATE TYPE "RewardGameId" AS ENUM (
    'MEMORY_MATCH',
    'PEBBLE_CATCH',
    'PATTERN_TAP',
    'PEBBLE_SORT'
);

CREATE TABLE "RewardGameRun" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "gameId" "RewardGameId" NOT NULL,
    "challenge" JSONB NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "claimedAt" TIMESTAMP(3),

    CONSTRAINT "RewardGameRun_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RewardGameRun_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "RewardGameRun_userId_startedAt_idx"
    ON "RewardGameRun"("userId", "startedAt");
CREATE INDEX "RewardGameRun_expiresAt_idx"
    ON "RewardGameRun"("expiresAt");

CREATE TABLE "RewardGameClaim" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "ledgerTransactionId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "amount" BIGINT NOT NULL DEFAULT 10,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RewardGameClaim_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RewardGameClaim_amount_check" CHECK ("amount" = 10),
    CONSTRAINT "RewardGameClaim_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "RewardGameClaim_runId_fkey"
        FOREIGN KEY ("runId") REFERENCES "RewardGameRun"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "RewardGameClaim_ledgerTransactionId_fkey"
        FOREIGN KEY ("ledgerTransactionId") REFERENCES "LedgerTransaction"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "RewardGameClaim_runId_key"
    ON "RewardGameClaim"("runId");
CREATE UNIQUE INDEX "RewardGameClaim_ledgerTransactionId_key"
    ON "RewardGameClaim"("ledgerTransactionId");
CREATE UNIQUE INDEX "RewardGameClaim_idempotencyKey_key"
    ON "RewardGameClaim"("idempotencyKey");
CREATE INDEX "RewardGameClaim_userId_createdAt_idx"
    ON "RewardGameClaim"("userId", "createdAt");

CREATE FUNCTION prevent_reward_game_claim_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'Reward game claims are append-only';
END;
$$;

CREATE TRIGGER "RewardGameClaim_append_only"
BEFORE UPDATE OR DELETE ON "RewardGameClaim"
FOR EACH ROW EXECUTE FUNCTION prevent_reward_game_claim_mutation();
