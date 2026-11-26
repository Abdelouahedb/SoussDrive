import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { createReviewSchema } from '@soussdrive/shared';
import type { z } from 'zod';
import { CurrentUser, type AuthUser } from '../common/auth.decorators.js';
import { uuidParam } from '../common/params.js';
import { ReviewsService } from './reviews.service.js';

@Controller()
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Post('requests/:id/review')
  @HttpCode(204)
  create(
    @CurrentUser() user: AuthUser,
    @Param('id', uuidParam) id: string,
    @Body({ schema: createReviewSchema }) body: z.output<typeof createReviewSchema>,
  ) {
    return this.reviews.create(id, user.id, body.stars, body.comment);
  }

  @Get('users/:id/reviews')
  list(@Param('id', uuidParam) id: string) {
    return this.reviews.listFor(id);
  }
}
