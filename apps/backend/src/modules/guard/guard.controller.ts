import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SupabaseAuthGuard } from '@core/auth/supabase.guard';
import { TenantGuard } from '@core/tenant/tenant.guard';
import { GuardService } from './guard.service';

/** Office: guards' duty times and PINs, and the gate devices they use. */
@ApiTags('Guards')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, TenantGuard)
@Controller('guards')
export class GuardController {
  constructor(private readonly service: GuardService) {}

  @ApiOperation({ summary: 'Security guards with duty time and PIN status' })
  @Get()
  async list(@Req() req: any) {
    return { success: true, data: await this.service.listGuards(req.user.id) };
  }

  @ApiOperation({ summary: 'Guards on duty now (any member of the society)' })
  @Get('on-duty')
  async onDuty() {
    return { success: true, data: await this.service.onDuty() };
  }

  @ApiOperation({ summary: 'The signed-in guard: name, duty time and whether a PIN is set' })
  @Get('me')
  async me(@Req() req: any) {
    return { success: true, data: await this.service.myGuard(req.user.id) };
  }

  @ApiOperation({ summary: 'A guard changes their own PIN (current PIN required)' })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('me/pin')
  async changeMyPin(@Body() body: { currentPin: string; newPin: string }, @Req() req: any) {
    return { success: true, data: await this.service.changeMyPin(req.user.id, body || ({} as any)) };
  }

  @ApiOperation({ summary: "Set a guard's duty time" })
  @Patch(':staffId/shift')
  async shift(@Param('staffId', ParseUUIDPipe) staffId: string, @Body() body: any, @Req() req: any) {
    return { success: true, data: await this.service.setShift(staffId, body || {}, req.user.id) };
  }

  @ApiOperation({ summary: 'Make a new 4-digit PIN for a guard (shown once)' })
  @Post(':staffId/pin')
  async pin(@Param('staffId', ParseUUIDPipe) staffId: string, @Req() req: any) {
    return { success: true, data: await this.service.resetPin(staffId, req.user.id) };
  }

  @ApiOperation({ summary: 'Paired gate devices' })
  @Get('devices')
  async devices(@Req() req: any) {
    return { success: true, data: await this.service.listDevices(req.user.id) };
  }

  @ApiOperation({ summary: 'Start pairing a gate device (returns a 15-minute code)' })
  @Post('devices')
  async createDevice(@Body() body: { name: string }, @Req() req: any) {
    return { success: true, data: await this.service.createDevice(body?.name, req.user.id) };
  }

  @ApiOperation({ summary: 'Remove a gate device' })
  @Delete('devices/:id')
  async revoke(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return { success: true, data: await this.service.revokeDevice(id, req.user.id) };
  }
}

/** Called by the gate device itself, before any guard is signed in. Authenticated by the device token. */
@ApiTags('Guards')
@Controller('gate-device')
export class GateDeviceController {
  constructor(private readonly service: GuardService) {}

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('pair')
  async pair(@Body() body: { code: string }) {
    return { success: true, data: await this.service.pair(body?.code) };
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('guards')
  async guards(@Body() body: { deviceToken: string }) {
    return { success: true, data: await this.service.deviceGuards(body?.deviceToken) };
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('sign-in')
  async signIn(@Body() body: { deviceToken: string; staffId: string; pin: string }) {
    return { success: true, data: await this.service.deviceSignIn(body || ({} as any)) };
  }
}
