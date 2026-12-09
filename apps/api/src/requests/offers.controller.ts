import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser, Roles, type AuthUser } from '../common/auth.decorators.js';
import { uuidParam } from '../common/params.js';
import { OffersService } from './offers.service.js';

@Controller('offers')
export class OffersController {
  constructor(private readonly offers: OffersService) {}

  /** Toutes les propositions du conducteur connecté et leur statut (en attente, acceptée, refusée…). */
  @Roles('DRIVER')
  @Get('mine')
  mine(@CurrentUser() user: AuthUser) {
    return this.offers.listForDriver(user.id);
  }

  @Roles('CLIENT')
  @Post(':id/accept')
  @HttpCode(204)
  accept(@CurrentUser() user: AuthUser, @Param('id', uuidParam) id: string) {
    return this.offers.accept(id, user.id);
  }

  @Roles('CLIENT')
  @Post(':id/decline')
  @HttpCode(204)
  decline(@CurrentUser() user: AuthUser, @Param('id', uuidParam) id: string) {
    return this.offers.decline(id, user.id);
  }

  @Roles('DRIVER')
  @Post(':id/withdraw')
  @HttpCode(204)
  withdraw(@CurrentUser() user: AuthUser, @Param('id', uuidParam) id: string) {
    return this.offers.withdraw(id, user.id);
  }
}
