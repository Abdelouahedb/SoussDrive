import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { ReviewDto } from '@soussdrive/shared';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Notation mutuelle une fois la course confirmée par le client. */
@Injectable()
export class ReviewsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(requestId: string, authorId: string, stars: number, comment?: string): Promise<void> {
    const ride = await this.prisma.rideRequest.findUnique({ where: { id: requestId } });
    if (!ride) throw new NotFoundException('Cette demande n’existe pas.');
    if (ride.clientId !== authorId && ride.driverId !== authorId) {
      throw new ForbiddenException('Seuls les participants de la course peuvent la noter.');
    }
    if (ride.status !== 'CONFIRMED') throw new ConflictException('Vous pourrez noter une fois la course confirmée.');
    const targetId = authorId === ride.clientId ? ride.driverId! : ride.clientId;

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.review.create({ data: { requestId, authorId, targetId, stars, comment: comment || null } });
        const agg = await tx.review.aggregate({ where: { targetId }, _avg: { stars: true }, _count: true });
        await tx.user.update({
          where: { id: targetId },
          data: { ratingAvg: agg._avg.stars ?? 0, ratingCount: agg._count },
        });
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('Vous avez déjà noté cette course.');
      }
      throw err;
    }
  }

  async listFor(userId: string): Promise<ReviewDto[]> {
    const rows = await this.prisma.review.findMany({
      where: { targetId: userId },
      include: { author: { select: { id: true, fullName: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map((r) => ({
      id: r.id,
      stars: r.stars,
      comment: r.comment,
      createdAt: r.createdAt.toISOString(),
      author: r.author,
    }));
  }
}
