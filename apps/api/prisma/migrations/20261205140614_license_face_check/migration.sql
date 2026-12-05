-- Vérification du permis : recto, verso, selfie et comparaison des visages.

-- CreateEnum
CREATE TYPE "FaceCheck" AS ENUM ('COMPUTED', 'NO_FACE_ON_LICENSE', 'UNAVAILABLE');

-- CreateEnum
CREATE TYPE "LicenseRejectReason" AS ENUM ('BLURRY', 'FACE_MISMATCH', 'INVALID_LICENSE');

-- L'ancienne photo unique devient le recto : on renomme la colonne pour garder les données.
ALTER TABLE "DriverProfile" RENAME COLUMN "licensePhotoUrl" TO "licenseFrontPath";

-- AlterTable
ALTER TABLE "DriverProfile" ADD COLUMN     "faceCheck" "FaceCheck",
ADD COLUMN     "faceSimilarity" DOUBLE PRECISION,
ADD COLUMN     "licenseBackPath" TEXT,
ADD COLUMN     "licenseRejectReason" "LicenseRejectReason",
ADD COLUMN     "licenseSubmittedAt" TIMESTAMP(3),
ADD COLUMN     "selfiePath" TEXT;

-- Les dossiers en attente n'ont ni verso ni selfie : ces conducteurs refont la vérification complète.
-- Le chemin de l'ancien recto est gardé ; le prochain envoi supprimera ce fichier.
UPDATE "DriverProfile" SET "licenseStatus" = 'NONE' WHERE "licenseStatus" = 'PENDING';
