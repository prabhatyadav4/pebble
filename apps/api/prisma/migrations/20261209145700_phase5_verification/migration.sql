ALTER TYPE "NotificationType" ADD VALUE 'ESCROW_INSPECTION_LINK';

CREATE TABLE "HandoverCredential" (
    "escrowId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "pinHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HandoverCredential_pkey" PRIMARY KEY ("escrowId"),
    CONSTRAINT "HandoverCredential_failedAttempts_check"
        CHECK ("failedAttempts" BETWEEN 0 AND 5),
    CONSTRAINT "HandoverCredential_escrowId_fkey"
        FOREIGN KEY ("escrowId") REFERENCES "Escrow"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "HandoverCredential_expiresAt_usedAt_idx"
    ON "HandoverCredential"("expiresAt", "usedAt");

CREATE TABLE "EscrowInspection" (
    "id" TEXT NOT NULL,
    "escrowId" TEXT NOT NULL,
    "buyerId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "linkTokenHash" TEXT,
    "linkUsedAt" TIMESTAMP(3),
    "verificationCodeHash" TEXT,
    "codeFailedAttempts" INTEGER NOT NULL DEFAULT 0,
    "codeLockedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EscrowInspection_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "EscrowInspection_escrowId_key" UNIQUE ("escrowId"),
    CONSTRAINT "EscrowInspection_codeFailedAttempts_check"
        CHECK ("codeFailedAttempts" BETWEEN 0 AND 5),
    CONSTRAINT "EscrowInspection_escrowId_fkey"
        FOREIGN KEY ("escrowId") REFERENCES "Escrow"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "EscrowInspection_buyerId_fkey"
        FOREIGN KEY ("buyerId") REFERENCES "User"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "InspectionProof" (
    "id" TEXT NOT NULL,
    "inspectionId" TEXT NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "objectKey" TEXT NOT NULL,
    "contentType" VARCHAR(32) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InspectionProof_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "InspectionProof_objectKey_key" UNIQUE ("objectKey"),
    CONSTRAINT "InspectionProof_contentType_check"
        CHECK ("contentType" IN ('image/jpeg', 'image/png', 'image/webp')),
    CONSTRAINT "InspectionProof_inspectionId_fkey"
        FOREIGN KEY ("inspectionId") REFERENCES "EscrowInspection"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "InspectionProof_uploadedById_fkey"
        FOREIGN KEY ("uploadedById") REFERENCES "User"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "InspectionProof_inspectionId_createdAt_idx"
    ON "InspectionProof"("inspectionId", "createdAt");

CREATE TABLE "InspectionView" (
    "id" TEXT NOT NULL,
    "inspectionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "proofId" TEXT,
    "viewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InspectionView_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "InspectionView_inspectionId_fkey"
        FOREIGN KEY ("inspectionId") REFERENCES "EscrowInspection"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "InspectionView_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "InspectionView_proofId_fkey"
        FOREIGN KEY ("proofId") REFERENCES "InspectionProof"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "InspectionView_inspectionId_viewedAt_idx"
    ON "InspectionView"("inspectionId", "viewedAt");
