import { Module } from '@nestjs/common';
import { NotificationModule } from '../notification/notification.module';
import { SecurityDeskController } from './security-desk.controller';
import { SecurityDeskService } from './security-desk.service';

@Module({ imports: [NotificationModule], controllers: [SecurityDeskController], providers: [SecurityDeskService] })
export class SecurityDeskModule {}
