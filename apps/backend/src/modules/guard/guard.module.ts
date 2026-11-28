import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GateDeviceController, GuardController } from './guard.controller';
import { GuardService } from './guard.service';

@Module({ imports: [AuthModule], controllers: [GuardController, GateDeviceController], providers: [GuardService] })
export class GuardModule {}
