import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { sendMessageSchema } from '@soussdrive/shared';
import type { Response } from 'express';
import { z } from 'zod';
import { CurrentUser, Public, type AuthUser } from '../common/auth.decorators.js';
import { uuidParam } from '../common/params.js';
import { chatUploadOptions } from './chat-uploads.js';
import { MessagesService } from './messages.service.js';

@Controller('requests/:id/messages')
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Param('id', uuidParam) id: string) {
    return this.messages.list(id, user.id);
  }

  /** Texte ou position partagée. */
  @Post()
  send(
    @CurrentUser() user: AuthUser,
    @Param('id', uuidParam) id: string,
    @Body({ schema: sendMessageSchema }) body: z.output<typeof sendMessageSchema>,
  ) {
    if ('location' in body) return this.messages.sendLocation(id, user.id, body.location.lat, body.location.lng);
    return this.messages.sendText(id, user.id, body.body);
  }

  /** Photo ou vidéo (champ « file » en multipart). */
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('media')
  @UseInterceptors(FileInterceptor('file', chatUploadOptions))
  sendMedia(
    @CurrentUser() user: AuthUser,
    @Param('id', uuidParam) id: string,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('Ajoutez une photo ou une vidéo.');
    return this.messages.sendMedia(id, user.id, file);
  }
}

/**
 * Photos et vidéos de la messagerie, servies par lien signé (voir MediaLinks).
 * Pas de jeton de connexion ici : le lien lui-même prouve l'accès, et il expire.
 * Express gère les requêtes partielles (Range), indispensables pour lire une vidéo sur iPhone.
 */
@Controller('media')
export class MediaController {
  constructor(private readonly messages: MessagesService) {}

  @Public()
  @Get(':token')
  async file(@Param('token', { schema: z.string().min(20).max(2000) }) token: string, @Res() res: Response) {
    const { root, file, mime } = await this.messages.mediaFile(token);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.sendFile(file, { root, headers: { 'Content-Type': mime } });
  }
}
