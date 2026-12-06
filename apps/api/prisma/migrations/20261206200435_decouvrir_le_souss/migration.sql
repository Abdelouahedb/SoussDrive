-- CreateEnum
CREATE TYPE "TripType" AS ENUM ('ONE_WAY', 'ROUND_TRIP');

-- AlterTable
ALTER TABLE "RideRequest" ADD COLUMN     "arrivedAt" TIMESTAMP(3),
ADD COLUMN     "clientReminderSentAt" TIMESTAMP(3),
ADD COLUMN     "driverReminderSentAt" TIMESTAMP(3),
ADD COLUMN     "durationMin" INTEGER,
ADD COLUMN     "returnAt" TIMESTAMP(3),
ADD COLUMN     "returnStartedAt" TIMESTAMP(3),
ADD COLUMN     "tripType" "TripType" NOT NULL DEFAULT 'ONE_WAY';

-- CreateTable
CREATE TABLE "Spot" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "province" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "crowdNote" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Spot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SpotPhoto" (
    "id" UUID NOT NULL,
    "spotId" UUID NOT NULL,
    "file" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "credit" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SpotPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Spot_published_rank_idx" ON "Spot"("published", "rank");

-- CreateIndex
CREATE INDEX "SpotPhoto_spotId_position_idx" ON "SpotPhoto"("spotId", "position");

-- AddForeignKey
ALTER TABLE "SpotPhoto" ADD CONSTRAINT "SpotPhoto_spotId_fkey" FOREIGN KEY ("spotId") REFERENCES "Spot"("id") ON DELETE CASCADE ON UPDATE CASCADE;
