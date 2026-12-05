import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  fromCentimes,
  SocketEvent,
  LOW_BALANCE_MAD,
  toCentimes,
  WalletEntryKind,
  type AdjustWalletInput,
  type AdminWalletDto,
  type DriverWalletRowDto,
  type TopUpInput,
  type WalletDto,
} from '@soussdrive/shared';
import { RealtimeService } from '../realtime/realtime.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';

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
    const wallet = await this.load(driverId);
    if (!wallet) throw new NotFoundException('Profil conducteur introuvable.');
    return wallet;
  }

  async viewForAdmin(driverId: string): Promise<AdminWalletDto> {
    const [wallet, driver] = await Promise.all([
      this.load(driverId),
      this.prisma.user.findFirst({
        where: { id: driverId, driverProfile: { isNot: null } },
        select: { id: true, fullName: true, phone: true },
      }),
    ]);
    if (!wallet || !driver) throw new NotFoundException('Conducteur introuvable.');
    return { ...wallet, driver };
  }

  async listForAdmin(): Promise<DriverWalletRowDto[]> {
    const rows = await this.prisma.driverProfile.findMany({
      orderBy: { balanceCentimes: 'asc' },
      select: {
        balanceCentimes: true,
        user: { select: { id: true, fullName: true, phone: true } },
        walletEntries: { orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true } },
      },
    });
    return rows.map((r) => ({
      driver: r.user,
      balanceMad: fromCentimes(r.balanceCentimes),
      lastEntryAt: r.walletEntries[0]?.createdAt.toISOString() ?? null,
    }));
  }

  /** Crédit (montant positif) ou débit (négatif) manuel par un administrateur, toujours accompagné d'un motif. */
  async adjust(driverId: string, input: AdjustWalletInput, adminId: string): Promise<AdminWalletDto> {
    const profile = await this.prisma.driverProfile.findUnique({ where: { userId: driverId }, select: { userId: true } });
    if (!profile) throw new NotFoundException('Conducteur introuvable.');
    const amountCentimes = toCentimes(input.amountMad);
    const balanceCentimes = await this.prisma.$transaction((tx) =>
      this.apply(tx, driverId, {
        kind: amountCentimes > 0 ? WalletEntryKind.ADMIN_CREDIT : WalletEntryKind.ADMIN_DEBIT,
        amountCentimes,
        note: input.note,
        adminId,
      }),
    );
    this.realtime.toUsers([driverId], SocketEvent.WALLET_UPDATED, { balanceMad: fromCentimes(balanceCentimes) });
    return this.viewForAdmin(driverId);
  }

  /** Solde et derniers mouvements d'un conducteur, ou null sans profil conducteur. */
  private async load(driverId: string): Promise<WalletDto | null> {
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
    if (!profile) return null;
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
    return this.view(driverId);
  }
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
}
