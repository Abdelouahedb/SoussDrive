import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  fromCentimes,
  LOW_BALANCE_MAD,
  SocketEvent,
  toCentimes,
  WalletEntryKind,
  type TopUpInput,
  type WalletDto,
} from '@soussdrive/shared';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';

export interface WalletMovement {
  kind: WalletEntryKind;
  /** Signé : positif = crédit, négatif = débit. */
  amountCentimes: number;
  commissionId?: string;
  idempotencyKey?: string;
  note?: string;
  adminId?: string;
}

const HISTORY_LIMIT = 50;
const TOPUP_NOTE = 'Paiement simulé (démo)';

/** Seul point d'écriture du solde prépayé : chaque variation du solde crée une ligne de mouvement. */
@Injectable()
export class WalletService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
  ) {}

  /** Incrémente le solde de façon atomique et enregistre le mouvement. À appeler dans une transaction. */
  async apply(tx: Tx, driverId: string, entry: WalletMovement): Promise<number> {
    const { balanceCentimes } = await tx.driverProfile.update({
      where: { userId: driverId },
      data: { balanceCentimes: { increment: entry.amountCentimes } },
      select: { balanceCentimes: true },
    });
    await tx.walletEntry.create({
      data: {
        driverId,
        kind: entry.kind,
        amountCentimes: entry.amountCentimes,
        balanceAfterCentimes: balanceCentimes,
        commissionId: entry.commissionId,
        idempotencyKey: entry.idempotencyKey,
        note: entry.note,
        adminId: entry.adminId,
      },
    });
    return balanceCentimes;
  }

  async view(driverId: string): Promise<WalletDto> {
    const profile = await this.prisma.driverProfile.findUnique({
      where: { userId: driverId },
      select: {
        balanceCentimes: true,
        walletEntries: {
          orderBy: { createdAt: 'desc' },
          take: HISTORY_LIMIT,
          include: {
            commission: { select: { request: { select: { id: true, originLabel: true, destLabel: true } } } },
          },
        },
      },
    });
    if (!profile) throw new NotFoundException('Profil conducteur introuvable.');
    return {
      balanceMad: fromCentimes(profile.balanceCentimes),
      low: profile.balanceCentimes < toCentimes(LOW_BALANCE_MAD),
      entries: profile.walletEntries.map((e) => ({
        id: e.id,
        kind: e.kind,
        amountMad: fromCentimes(e.amountCentimes),
        balanceAfterMad: fromCentimes(e.balanceAfterCentimes),
        note: e.note,
        ride: e.commission
          ? {
              requestId: e.commission.request.id,
              origin: e.commission.request.originLabel,
              destination: e.commission.request.destLabel,
            }
          : null,
        createdAt: e.createdAt.toISOString(),
      })),
    };
  }

  async topUp(driverId: string, input: TopUpInput): Promise<WalletDto> {
    try {
      // Incrément et ligne dans la même transaction : une clé en double annule aussi l'incrément.
      await this.prisma.$transaction((tx) =>
        this.apply(tx, driverId, {
          kind: WalletEntryKind.TOPUP,
          amountCentimes: toCentimes(input.amountMad),
          idempotencyKey: input.idempotencyKey,
          note: TOPUP_NOTE,
        }),
      );
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const existing = await this.prisma.walletEntry.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        select: { driverId: true },
      });
      if (!existing) throw error;
      if (existing.driverId !== driverId) throw new ConflictException('Cette recharge a déjà été utilisée.');
      return this.view(driverId);
    }
    this.realtime.toUsers([driverId], SocketEvent.WALLET_UPDATED, {});
    return this.view(driverId);
  }
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
}
