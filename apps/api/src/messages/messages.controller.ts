import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { sendMessageSchema } from '@soussdrive/shared';
import type { z } from 'zod';
import { CurrentUser, type AuthUser } from '../common/auth.decorators.js';
import { uuidParam } from '../common/params.js';
import { MessagesService } from './messages.service.js';

@Controller('requests/:id/messages')
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Param('id', uuidParam) id: string) {
    return this.messages.list(id, user.id);
  }

  @Post()
  send(
    @CurrentUser() user: AuthUser,
    @Param('id', uuidParam) id: string,
    @Body({ schema: sendMessageSchema }) body: z.output<typeof sendMessageSchema>,
  ) {
    return this.messages.send(id, user.id, body.body);
  }
}
