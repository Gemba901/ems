import { TenancyModule } from 'src/tenancy/tenancy.module';
import { ConfigModule } from '@nestjs/config';
import { Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { PrismaModule } from 'src/prisma/prisma.module';
import { EmailService } from './channels/email.service';
import { SmsService } from './channels/sms.service';
import { WhatsappService } from './channels/whatsapp.service';
import { ChannelDispatcherService } from './channels/channel-dispatcher.service';
import { EmsIdentityExpiryReminderJob } from '../ems/identity/identity-expiry-reminder.job';

@Module({
  imports: [TenancyModule, ConfigModule, PrismaModule],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    EmsIdentityExpiryReminderJob,
    EmailService,
    SmsService,
    WhatsappService,
    ChannelDispatcherService,
  ],
  exports: [NotificationsService, EmailService],
})
export class NotificationsModule {}
