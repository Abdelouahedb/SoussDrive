import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { topUpSchema } from '@soussdrive/shared';
import type { z } from 'zod';
import { CurrentUser, Roles, type AuthUser } from '../common/auth.decorators.js';
import { WalletService } from './wallet.service.js';

@Roles('DRIVER')
@Controller('wallet')
export class WalletController {
  constructor(private readonly wallet: WalletService) {}

  @Get()
  view(@CurrentUser() user: AuthUser) {
    return this.wallet.view(user.id);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('top-ups')
  @HttpCode(200)
  topUp(@CurrentUser() user: AuthUser, @Body({ schema: topUpSchema }) body: z.output<typeof topUpSchema>) {
    return this.wallet.topUp(user.id, body);
  }
}
