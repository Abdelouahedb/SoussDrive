import { Module } from '@nestjs/common';
import { MediaLinks } from './media-links.js';
import { MediaController, MessagesController } from './messages.controller.js';
import { MessagesService } from './messages.service.js';

@Module({ controllers: [MessagesController, MediaController], providers: [MessagesService, MediaLinks] })
export class MessagesModule {}
