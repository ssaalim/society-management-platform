import { Module } from '@nestjs/common';
import { NotificationModule } from '../notification/notification.module';
import { GateOpsController } from './gate-ops.controller';
import { GateOpsService } from './gate-ops.service';
import { SecurityDeskController } from './security-desk.controller';
import { SecurityDeskService } from './security-desk.service';

@Module({ imports: [NotificationModule], controllers: [GateOpsController, SecurityDeskController], providers: [SecurityDeskService, GateOpsService] })
export class SecurityDeskModule {}
