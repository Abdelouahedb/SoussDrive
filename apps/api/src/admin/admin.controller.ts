import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query, Res } from '@nestjs/common';
import { adjustWalletSchema, pricingSettingsSchema, reviewLicenseSchema, setUserActiveSchema } from '@soussdrive/shared';
import type { Response } from 'express';
import { z } from 'zod';
import { CurrentUser, Roles, type AuthUser } from '../common/auth.decorators.js';
import { uuidParam } from '../common/params.js';
import { LicenseService } from '../license/license.service.js';
import { WalletService } from '../wallet/wallet.service.js';
import { AdminService } from './admin.service.js';

const licensePhotoParam = { schema: z.enum(['front', 'back', 'selfie'], 'Photo inconnue : front, back ou selfie.') };

const usersQuery = z.object({
  role: z.enum(['CLIENT', 'DRIVER', 'ADMIN']).optional(),
  q: z.string().trim().max(80).optional(),
  pendingLicense: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

@Roles('ADMIN')
@Controller('admin')
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly wallets: WalletService,
    private readonly license: LicenseService,
  ) {}

  @Get('stats')
  stats() {
    return this.admin.stats();
  }

  @Get('users')
  users(@Query({ schema: usersQuery }) q: z.output<typeof usersQuery>) {
    return this.admin.users(q.role, q.q, q.pendingLicense);
  }

  @Patch('users/:id/active')
  @HttpCode(204)
  setActive(
    @Param('id', uuidParam) id: string,
    @Body({ schema: setUserActiveSchema }) body: z.output<typeof setUserActiveSchema>,
  ) {
    return this.admin.setActive(id, body.isActive);
  }

  /** Valider, ou refuser avec un motif que le conducteur verra. */
  @Post('users/:id/license')
  @HttpCode(204)
  reviewLicense(
    @Param('id', uuidParam) id: string,
    @Body({ schema: reviewLicenseSchema }) body: z.output<typeof reviewLicenseSchema>,
  ) {
    return this.license.review(id, body);
  }

  /** Recto, verso ou selfie du dossier : servis uniquement aux administrateurs, jamais en accès public (TS13). */
  @Get('users/:id/license/:photo')
  async licensePhoto(
    @Param('id', uuidParam) id: string,
    @Param('photo', licensePhotoParam) photo: z.output<typeof licensePhotoParam.schema>,
    @Res() res: Response,
  ) {
    const { root, file } = await this.license.photoFile(id, photo);
    res.sendFile(file, { root });
  }

  @Get('settings')
  getSettings() {
    return this.admin.getSettings();
  }

  @Put('settings')
  updateSettings(@Body({ schema: pricingSettingsSchema }) body: z.output<typeof pricingSettingsSchema>) {
    return this.admin.updateSettings(body);
  }

  @Get('commissions')
  commissions() {
    return this.admin.commissions();
  }

  @Get('wallets')
  listWallets() {
    return this.wallets.listForAdmin();
  }

  @Get('wallets/:driverId')
  wallet(@Param('driverId', uuidParam) driverId: string) {
    return this.wallets.viewForAdmin(driverId);
  }

  @Post('wallets/:driverId/adjust')
  @HttpCode(200)
  adjustWallet(
    @Param('driverId', uuidParam) driverId: string,
    @Body({ schema: adjustWalletSchema }) body: z.output<typeof adjustWalletSchema>,
    @CurrentUser() user: AuthUser,
  ) {
    return this.wallets.adjust(driverId, body, user.id);
  }

  @Get('requests')
  requests(@CurrentUser() user: AuthUser) {
    return this.admin.recentRequests(user.id);
  }
}
