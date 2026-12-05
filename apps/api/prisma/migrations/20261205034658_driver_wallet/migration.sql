-- CreateEnum
CREATE TYPE "WalletEntryKind" AS ENUM ('TOPUP', 'COMMISSION', 'ADMIN_CREDIT', 'ADMIN_DEBIT', 'OPENING');

-- AlterTable
ALTER TABLE "DriverProfile" ADD COLUMN     "balanceCentimes" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "WalletEntry" (
    "id" UUID NOT NULL,
    "driverId" UUID NOT NULL,
    "kind" "WalletEntryKind" NOT NULL,
    "amountCentimes" INTEGER NOT NULL,
    "balanceAfterCentimes" INTEGER NOT NULL,
    "commissionId" UUID,
    "idempotencyKey" TEXT,
    "note" TEXT,
    "adminId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WalletEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WalletEntry_commissionId_key" ON "WalletEntry"("commissionId");

-- CreateIndex
CREATE UNIQUE INDEX "WalletEntry_idempotencyKey_key" ON "WalletEntry"("idempotencyKey");

-- CreateIndex
CREATE INDEX "WalletEntry_driverId_createdAt_idx" ON "WalletEntry"("driverId", "createdAt");

-- AddForeignKey
ALTER TABLE "WalletEntry" ADD CONSTRAINT "WalletEntry_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "DriverProfile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletEntry" ADD CONSTRAINT "WalletEntry_commissionId_fkey" FOREIGN KEY ("commissionId") REFERENCES "Commission"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Reprise des commissions impayées : elles deviennent le solde de départ (négatif) du conducteur.
INSERT INTO "WalletEntry" ("id", "driverId", "kind", "amountCentimes", "balanceAfterCentimes", "note", "createdAt")
SELECT gen_random_uuid(), "driverId", 'OPENING'::"WalletEntryKind", -ROUND(SUM("amountMad") * 100)::int, -ROUND(SUM("amountMad") * 100)::int,
       'Commissions impayées avant le solde prépayé', now()
FROM "Commission" WHERE "status" = 'DUE' GROUP BY "driverId";

UPDATE "DriverProfile" d SET "balanceCentimes" = w."amountCentimes"
FROM "WalletEntry" w WHERE w."driverId" = d."userId" AND w."kind" = 'OPENING';

UPDATE "Commission" SET "status" = 'PAID', "paidAt" = now() WHERE "status" = 'DUE';
