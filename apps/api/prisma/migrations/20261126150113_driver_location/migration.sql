-- AlterTable
ALTER TABLE "RideRequest" ADD COLUMN     "driverDistanceKm" DOUBLE PRECISION,
ADD COLUMN     "driverEtaMin" DOUBLE PRECISION,
ADD COLUMN     "driverLat" DOUBLE PRECISION,
ADD COLUMN     "driverLng" DOUBLE PRECISION,
ADD COLUMN     "driverLocatedAt" TIMESTAMP(3);
