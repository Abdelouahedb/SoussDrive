import { Injectable, NotFoundException } from '@nestjs/common';
import type { AdminStatsDto, AdminUserDto, CommissionDto, PricingSettings, RideRequestDto } from '@soussdrive/shared';
import { join } from 'node:path';
import type { Prisma, Role } from '../generated/prisma/client.js';
import { requestInclude, toMe, toRequest } from '../common/mappers.js';
import { SettingsService } from '../pricing/settings.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UPLOAD_ROOT } from '../users/uploads.js';

/** F7 : gestion simple des utilisateurs, vérification des permis, tarifs et commissions. */
@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  async stats(): Promise<AdminStatsDto> {
    const [users, drivers, openRequests, completedRides, due, paid, pendingLicenses] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { role: 'DRIVER' } }),
      this.prisma.rideRequest.count({ where: { status: 'OPEN' } }),
      this.prisma.rideRequest.count({ where: { status: 'CONFIRMED' } }),
      this.prisma.commission.aggregate({ where: { status: 'DUE' }, _sum: { amountMad: true } }),
      this.prisma.commission.aggregate({ where: { status: 'PAID' }, _sum: { amountMad: true } }),
      this.prisma.driverProfile.count({ where: { licenseStatus: 'PENDING' } }),
    ]);
    return {
      users,
      drivers,
      openRequests,
      completedRides,
      commissionDueMad: due._sum.amountMad ?? 0,
      commissionPaidMad: paid._sum.amountMad ?? 0,
      pendingLicenses,
    };
  }

  async users(role?: Role, q?: string, pendingLicense?: boolean): Promise<AdminUserDto[]> {
    const where: Prisma.UserWhereInput = {};
    if (role) where.role = role;
    if (pendingLicense) where.driverProfile = { licenseStatus: 'PENDING' };
    if (q) {
      where.OR = [{ fullName: { contains: q, mode: 'insensitive' } }, { phone: { contains: q } }];
    }
    const rows = await this.prisma.user.findMany({
      where,
      include: { driverProfile: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return rows.map((u) => ({
      ...toMe(u),
      licensePhotoUrl: u.driverProfile?.licensePhotoUrl ? `/admin/users/${u.id}/license` : null,
    }));
  }

  async setActive(id: string, isActive: boolean): Promise<void> {
    await this.prisma.user.update({
      where: { id },
      // Suspendre un compte invalide aussi ses sessions.
      data: { isActive, tokenVersion: isActive ? undefined : { increment: 1 } },
    });
  }

  async reviewLicense(id: string, decision: 'APPROVED' | 'REJECTED'): Promise<void> {
    const { count } = await this.prisma.driverProfile.updateMany({
      where: { userId: id },
      data: { licenseStatus: decision },
    });
    if (!count) throw new NotFoundException('Ce conducteur n’existe pas.');
  }

  async licensePath(id: string): Promise<string> {
    const p = await this.prisma.driverProfile.findUnique({ where: { userId: id } });
    if (!p?.licensePhotoUrl) throw new NotFoundException('Aucune photo de permis pour ce conducteur.');
    return join(UPLOAD_ROOT, p.licensePhotoUrl);
  }

  getSettings(): Promise<PricingSettings> {
    return this.settings.get();
  }

  updateSettings(s: PricingSettings): Promise<PricingSettings> {
    return this.settings.update(s);
  }

  async commissions(status?: 'DUE' | 'PAID'): Promise<CommissionDto[]> {
    const rows = await this.prisma.commission.findMany({
      where: status ? { status } : {},
      include: {
        driver: { select: { id: true, fullName: true, phone: true } },
        request: { select: { originLabel: true, destLabel: true, priceMad: true, finalPriceMad: true, departureAt: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return rows.map((c) => ({
      id: c.id,
      requestId: c.requestId,
      amountMad: c.amountMad,
      rate: c.rate,
      status: c.status,
      createdAt: c.createdAt.toISOString(),
      driver: c.driver,
      ride: {
        origin: c.request.originLabel,
        destination: c.request.destLabel,
        priceMad: c.request.finalPriceMad ?? c.request.priceMad,
        departureAt: c.request.departureAt.toISOString(),
      },
    }));
  }

  async markPaid(id: string): Promise<void> {
    const { count } = await this.prisma.commission.updateMany({
      where: { id, status: 'DUE' },
      data: { status: 'PAID', paidAt: new Date() },
    });
    if (!count) throw new NotFoundException('Commission introuvable ou déjà réglée.');
  }

  async recentRequests(adminId: string): Promise<RideRequestDto[]> {
    const rows = await this.prisma.rideRequest.findMany({
      include: requestInclude(adminId),
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map((r) => toRequest(r, adminId));
  }
}
