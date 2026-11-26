import { Global, Module } from '@nestjs/common';
import { MailService } from '../mail/mail.service.js';
import { EmailVerificationService } from './email-verification.service.js';

@Global()
@Module({ providers: [MailService, EmailVerificationService], exports: [MailService, EmailVerificationService] })
export class EmailModule {}
