import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query, Res } from '@nestjs/common';
import { pricingSettingsSchema, reviewLicenseSchema, setUserActiveSchema } from '@soussdrive/shared';
import type { Response } from 'express';
import { z } from 'zod';
import { CurrentUser, Roles, type AuthUser } from '../common/auth.decorators.js';
import { uuidParam } from '../common/params.js';
import { AdminService } from './admin.service.js';

const usersQuery = z.object({
  role: z.enum(['CLIENT', 'DRIVER', 'ADMIN']).optional(),
  q: z.string().trim().max(80).optional(),
  pendingLicense: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});
const commissionsQuery = z.object({ status: z.enum(['DUE', 'PAID']).optional() });

@Roles('ADMIN')
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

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

  @Post('users/:id/license')
  @HttpCode(204)
  reviewLicense(
    @Param('id', uuidParam) id: string,
    @Body({ schema: reviewLicenseSchema }) body: z.output<typeof reviewLicenseSchema>,
  ) {
    return this.admin.reviewLicense(id, body.decision);
  }

  /** Photo du permis : servie uniquement aux administrateurs, jamais en accès public. */
  @Get('users/:id/license')
  async license(@Param('id', uuidParam) id: string, @Res() res: Response) {
    res.sendFile(await this.admin.licensePath(id));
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
  commissions(@Query({ schema: commissionsQuery }) q: z.output<typeof commissionsQuery>) {
    return this.admin.commissions(q.status);
  }

  @Post('commissions/:id/paid')
  @HttpCode(204)
  markPaid(@Param('id', uuidParam) id: string) {
    return this.admin.markPaid(id);
  }

  @Get('requests')
  requests(@CurrentUser() user: AuthUser) {
    return this.admin.recentRequests(user.id);
  }
}
