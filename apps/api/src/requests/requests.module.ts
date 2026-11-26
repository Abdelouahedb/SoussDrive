import { Module } from '@nestjs/common';
import { LifecycleService } from './lifecycle.service.js';
import { OffersController } from './offers.controller.js';
import { OffersService } from './offers.service.js';
import { RequestsController } from './requests.controller.js';
import { RequestsService } from './requests.service.js';

@Module({
  controllers: [RequestsController, OffersController],
  providers: [RequestsService, OffersService, LifecycleService],
})
export class RequestsModule {}
