import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { createOfferSchema, createRequestSchema, locationSchema, requestFeedQuerySchema } from '@soussdrive/shared';
import type { z } from 'zod';
import { CurrentUser, Roles, type AuthUser } from '../common/auth.decorators.js';
import { uuidParam } from '../common/params.js';
import { LifecycleService } from './lifecycle.service.js';
import { OffersService } from './offers.service.js';
import { RequestsService } from './requests.service.js';

@Controller('requests')
export class RequestsController {
  constructor(
    private readonly requests: RequestsService,
    private readonly offers: OffersService,
    private readonly lifecycle: LifecycleService,
  ) {}

  @Roles('CLIENT')
  @Post()
  create(@CurrentUser() user: AuthUser, @Body({ schema: createRequestSchema }) body: z.output<typeof createRequestSchema>) {
    return this.requests.create(user.id, body);
  }

  @Roles('CLIENT')
  @Get('mine')
  mine(@CurrentUser() user: AuthUser) {
    return this.requests.listForClient(user.id);
  }

  @Roles('DRIVER')
  @Get('feed')
  feed(@CurrentUser() user: AuthUser, @Query({ schema: requestFeedQuerySchema }) q: z.output<typeof requestFeedQuerySchema>) {
    return this.requests.feed(user.id, q);
  }

  @Roles('DRIVER')
  @Get('driver')
  driverRides(@CurrentUser() user: AuthUser) {
    return this.requests.listForDriver(user.id);
  }

  @Get(':id')
  detail(@CurrentUser() user: AuthUser, @Param('id', uuidParam) id: string) {
    return this.requests.detail(id, user);
  }

  @Roles('CLIENT')
  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: AuthUser, @Param('id', uuidParam) id: string) {
    return this.requests.cancel(id, user.id);
  }

  @Roles('DRIVER')
  @Post(':id/dismiss')
  @HttpCode(204)
  dismiss(@CurrentUser() user: AuthUser, @Param('id', uuidParam) id: string) {
    return this.requests.dismiss(id, user.id);
  }

  @Roles('CLIENT')
  @Get(':id/offers')
  listOffers(@CurrentUser() user: AuthUser, @Param('id', uuidParam) id: string) {
    return this.offers.listForRequest(id, user.id);
  }

  @Roles('DRIVER')
  @Post(':id/offers')
  submitOffer(
    @CurrentUser() user: AuthUser,
    @Param('id', uuidParam) id: string,
    @Body({ schema: createOfferSchema }) body: z.output<typeof createOfferSchema>,
  ) {
    return this.offers.submit(id, user.id, body.priceMad, body.message);
  }

  @Roles('DRIVER')
  @Post(':id/start')
  @HttpCode(204)
  start(@CurrentUser() user: AuthUser, @Param('id', uuidParam) id: string) {
    return this.lifecycle.start(id, user.id);
  }

  @Roles('DRIVER')
  @Post(':id/arrive')
  @HttpCode(204)
  arrive(@CurrentUser() user: AuthUser, @Param('id', uuidParam) id: string) {
    return this.lifecycle.arrive(id, user.id);
  }

  @Roles('DRIVER')
  @Post(':id/return')
  @HttpCode(204)
  startReturn(@CurrentUser() user: AuthUser, @Param('id', uuidParam) id: string) {
    return this.lifecycle.startReturn(id, user.id);
  }

  @Roles('DRIVER')
  @Post(':id/complete')
  @HttpCode(204)
  complete(@CurrentUser() user: AuthUser, @Param('id', uuidParam) id: string) {
    return this.lifecycle.complete(id, user.id);
  }

  @Roles('DRIVER')
  @Post(':id/release')
  @HttpCode(204)
  release(@CurrentUser() user: AuthUser, @Param('id', uuidParam) id: string) {
    return this.lifecycle.release(id, user.id);
  }

  /** Le conducteur choisi partage sa position (toutes les ~10 s pendant que l'app est ouverte). */
  @Roles('DRIVER')
  @Post(':id/location')
  @HttpCode(204)
  location(
    @CurrentUser() user: AuthUser,
    @Param('id', uuidParam) id: string,
    @Body({ schema: locationSchema }) body: z.output<typeof locationSchema>,
  ) {
    return this.lifecycle.updateDriverLocation(id, user.id, body);
  }

  @Roles('CLIENT')
  @Post(':id/confirm-start')
  @HttpCode(204)
  confirmStart(@CurrentUser() user: AuthUser, @Param('id', uuidParam) id: string) {
    return this.lifecycle.confirmStart(id, user.id);
  }

  @Roles('CLIENT')
  @Post(':id/confirm')
  @HttpCode(204)
  confirm(@CurrentUser() user: AuthUser, @Param('id', uuidParam) id: string) {
    return this.lifecycle.confirm(id, user.id);
  }
}
