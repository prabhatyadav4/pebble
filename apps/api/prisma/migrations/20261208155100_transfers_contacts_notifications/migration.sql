CREATE TYPE "PaymentRequestStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED');
CREATE TYPE "NotificationType" AS ENUM (
    'PAYMENT_RECEIVED',
    'PAYMENT_REQUEST_RECEIVED',
    'PAYMENT_REQUEST_ACCEPTED',
    'PAYMENT_REQUEST_DECLINED'
);

ALTER TABLE "User"
    ADD COLUMN "publicId" VARCHAR(24),
    ADD COLUMN "displayName" VARCHAR(60),
    ADD COLUMN "avatar" VARCHAR(2048);

UPDATE "User"
SET
    "publicId" = translate(
        rtrim(
            encode(decode(md5(gen_random_uuid()::text), 'hex'), 'base64'),
            E'\n='
        ),
        '+/',
        '-_'
    ),
    "displayName" = "username";

ALTER TABLE "User"
    ALTER COLUMN "publicId" SET NOT NULL,
    ALTER COLUMN "displayName" SET NOT NULL;
CREATE UNIQUE INDEX "User_publicId_key" ON "User"("publicId");

CREATE TABLE "Contact" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "contactUserId" TEXT NOT NULL,
    "nickname" VARCHAR(60),
    "favorite" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Contact_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Contact_not_self_check" CHECK ("ownerId" <> "contactUserId"),
    CONSTRAINT "Contact_ownerId_fkey"
        FOREIGN KEY ("ownerId") REFERENCES "User"("id")
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Contact_contactUserId_fkey"
        FOREIGN KEY ("contactUserId") REFERENCES "User"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Contact_ownerId_contactUserId_key"
    ON "Contact"("ownerId", "contactUserId");
CREATE INDEX "Contact_ownerId_favorite_createdAt_idx"
    ON "Contact"("ownerId", "favorite", "createdAt");

CREATE TABLE "PaymentRequest" (
    "id" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "note" VARCHAR(280),
    "status" "PaymentRequestStatus" NOT NULL DEFAULT 'PENDING',
    "idempotencyKey" TEXT NOT NULL,
    "acceptedTransactionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentRequest_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PaymentRequest_amount_positive_check" CHECK ("amount" > 0),
    CONSTRAINT "PaymentRequest_not_self_check" CHECK ("requesterId" <> "recipientId"),
    CONSTRAINT "PaymentRequest_requesterId_fkey"
        FOREIGN KEY ("requesterId") REFERENCES "User"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "PaymentRequest_recipientId_fkey"
        FOREIGN KEY ("recipientId") REFERENCES "User"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "PaymentRequest_acceptedTransactionId_fkey"
        FOREIGN KEY ("acceptedTransactionId") REFERENCES "LedgerTransaction"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "PaymentRequest_idempotencyKey_key"
    ON "PaymentRequest"("idempotencyKey");
CREATE UNIQUE INDEX "PaymentRequest_acceptedTransactionId_key"
    ON "PaymentRequest"("acceptedTransactionId");
CREATE INDEX "PaymentRequest_recipientId_status_createdAt_idx"
    ON "PaymentRequest"("recipientId", "status", "createdAt");
CREATE INDEX "PaymentRequest_requesterId_status_createdAt_idx"
    ON "PaymentRequest"("requesterId", "status", "createdAt");

CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "body" VARCHAR(280) NOT NULL,
    "data" JSONB,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Notification_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "Notification_userId_readAt_createdAt_idx"
    ON "Notification"("userId", "readAt", "createdAt");
