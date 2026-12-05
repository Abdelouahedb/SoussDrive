import { Module } from '@nestjs/common';
import { ExpiryService } from './expiry.service.js';
import { LifecycleService } from './lifecycle.service.js';
import { OffersController } from './offers.controller.js';
import { OffersService } from './offers.service.js';
import { RequestsController } from './requests.controller.js';
import { RequestsService } from './requests.service.js';
import { WalletModule } from '../wallet/wallet.module.js';

@Module({
  imports: [WalletModule],
  controllers: [RequestsController, OffersController],
  providers: [RequestsService, OffersService, LifecycleService, ExpiryService],
})
export class RequestsModule {}
