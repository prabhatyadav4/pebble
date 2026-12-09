CREATE TYPE "EscrowMode" AS ENUM ('SCHEDULED', 'HANDOVER', 'INSPECTION');
CREATE TYPE "EscrowStatus" AS ENUM (
    'CREATED',
    'RESERVED',
    'DELIVERED',
    'DISPUTED',
    'RESOLVED',
    'RELEASED',
    'REFUNDED',
    'EXPIRED'
);
CREATE TYPE "EscrowResolution" AS ENUM ('REFUND', 'RELEASE', 'SPLIT');

CREATE TABLE "Escrow" (
    "id" TEXT NOT NULL,
    "buyerId" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "mode" "EscrowMode" NOT NULL,
    "amount" BIGINT NOT NULL,
    "feeAmount" BIGINT NOT NULL,
    "status" "EscrowStatus" NOT NULL DEFAULT 'CREATED',
    "scheduledAt" TIMESTAMP(3),
    "deliveryDeadline" TIMESTAMP(3),
    "cancellationCutoffAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "inspectionEndsAt" TIMESTAMP(3),
    "terms" VARCHAR(2000) NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "reserveTransactionId" TEXT,
    "finalTransactionId" TEXT,
    "resolution" "EscrowResolution",
    "buyerPercent" INTEGER,
    "resolutionReason" VARCHAR(280),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Escrow_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Escrow_amount_positive_check" CHECK ("amount" > 0),
    CONSTRAINT "Escrow_fee_range_check" CHECK ("feeAmount" >= 0 AND "feeAmount" <= "amount"),
    CONSTRAINT "Escrow_participants_check" CHECK ("buyerId" <> "sellerId"),
    CONSTRAINT "Escrow_mode_dates_check" CHECK (
        ("mode" = 'SCHEDULED' AND "scheduledAt" IS NOT NULL AND "deliveryDeadline" IS NULL) OR
        ("mode" IN ('HANDOVER', 'INSPECTION') AND "scheduledAt" IS NULL AND "deliveryDeadline" IS NOT NULL)
    ),
    CONSTRAINT "Escrow_buyerPercent_range_check" CHECK (
        "buyerPercent" IS NULL OR ("buyerPercent" >= 0 AND "buyerPercent" <= 100)
    ),
    CONSTRAINT "Escrow_buyerId_fkey"
        FOREIGN KEY ("buyerId") REFERENCES "User"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Escrow_sellerId_fkey"
        FOREIGN KEY ("sellerId") REFERENCES "User"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Escrow_reserveTransactionId_fkey"
        FOREIGN KEY ("reserveTransactionId") REFERENCES "LedgerTransaction"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Escrow_finalTransactionId_fkey"
        FOREIGN KEY ("finalTransactionId") REFERENCES "LedgerTransaction"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Escrow_idempotencyKey_key" ON "Escrow"("idempotencyKey");
CREATE UNIQUE INDEX "Escrow_reserveTransactionId_key" ON "Escrow"("reserveTransactionId");
CREATE UNIQUE INDEX "Escrow_finalTransactionId_key" ON "Escrow"("finalTransactionId");
CREATE INDEX "Escrow_buyerId_status_updatedAt_idx" ON "Escrow"("buyerId", "status", "updatedAt");
CREATE INDEX "Escrow_sellerId_status_updatedAt_idx" ON "Escrow"("sellerId", "status", "updatedAt");
CREATE INDEX "Escrow_status_scheduledAt_idx" ON "Escrow"("status", "scheduledAt");
CREATE INDEX "Escrow_status_deliveryDeadline_idx" ON "Escrow"("status", "deliveryDeadline");
CREATE INDEX "Escrow_status_inspectionEndsAt_idx" ON "Escrow"("status", "inspectionEndsAt");

CREATE TABLE "EscrowEvent" (
    "id" TEXT NOT NULL,
    "escrowId" TEXT NOT NULL,
    "actorId" TEXT,
    "fromStatus" "EscrowStatus",
    "toStatus" "EscrowStatus" NOT NULL,
    "reason" VARCHAR(280) NOT NULL,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EscrowEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "EscrowEvent_escrowId_fkey"
        FOREIGN KEY ("escrowId") REFERENCES "Escrow"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "EscrowEvent_actorId_fkey"
        FOREIGN KEY ("actorId") REFERENCES "User"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "EscrowEvent_idempotencyKey_key" ON "EscrowEvent"("idempotencyKey");
CREATE INDEX "EscrowEvent_escrowId_createdAt_idx" ON "EscrowEvent"("escrowId", "createdAt");

CREATE FUNCTION prevent_escrow_event_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'Escrow events are append-only';
END;
$$;

CREATE TRIGGER "EscrowEvent_append_only"
BEFORE UPDATE OR DELETE ON "EscrowEvent"
FOR EACH ROW EXECUTE FUNCTION prevent_escrow_event_mutation();
