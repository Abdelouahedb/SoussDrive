import { busyWindow, conflictsWithExcursion } from '@soussdrive/shared';
import { formatHour } from '../common/format-time.js';
import type { Prisma, RideRequest } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';

/**
 * Un conducteur ne peut pas assurer une course en même temps qu'une excursion.
 * Renvoie une course du conducteur (acceptée ou en cours, autre que `ride`) qui chevauche `ride`
 * alors que l'une des deux est une excursion, ou null.
 */
export async function findExcursionConflict(
  db: Prisma.TransactionClient | PrismaService,
  driverId: string,
  ride: RideRequest,
): Promise<RideRequest | null> {
  const mine = await db.rideRequest.findMany({
    where: { driverId, status: { in: ['MATCHED', 'IN_PROGRESS'] }, id: { not: ride.id } },
  });
  return mine.find((other) => conflictsWithExcursion(ride, other)) ?? null;
}

/** Message affiché au conducteur : `other` est la course déjà acceptée, `ride` celle qu'il veut prendre. */
export function conflictMessage(ride: RideRequest, other: RideRequest): string {
  if (other.tripType === 'ROUND_TRIP') {
    return `Vous avez une excursion de ${formatHour(other.departureAt)} à ${formatHour(busyWindow(other).end)} : vous ne pouvez pas prendre de course pendant ce temps.`;
  }
  return `Cette excursion chevauche votre course de ${formatHour(other.departureAt)} : vous ne pouvez pas prendre les deux.`;
}
