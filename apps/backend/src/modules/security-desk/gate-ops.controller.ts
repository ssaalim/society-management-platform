import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SupabaseAuthGuard } from '@core/auth/supabase.guard';
import { TenantGuard } from '@core/tenant/tenant.guard';
import { GateOpsService } from './gate-ops.service';

@ApiTags('Security desk')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, TenantGuard)
@Controller('security')
export class GateOpsController {
  constructor(private readonly service: GateOpsService) {}

  @ApiOperation({ summary: 'Log a parcel at the gate (tells the flat, with a pickup code)' })
  @Post('parcels')
  async log(@Body() body: any, @Req() req: any) {
    return { success: true, data: await this.service.logParcel(body, req.user.id) };
  }

  @ApiOperation({ summary: 'Parcels at the gate (or the last 30 days with ?scope=recent)' })
  @Get('parcels')
  async list(@Query('scope') scope: string, @Req() req: any) {
    return { success: true, data: await this.service.listParcels(req.user.id, scope === 'recent' ? 'recent' : 'gate') };
  }

  @ApiOperation({ summary: "My flats' parcels (with pickup codes)" })
  @Get('parcels/mine')
  async mine(@Req() req: any) {
    return { success: true, data: await this.service.myParcels(req.user.id) };
  }

  @ApiOperation({ summary: 'Hand a parcel over against its pickup code' })
  @Post('parcels/:id/handover')
  async handover(@Param('id', ParseUUIDPipe) id: string, @Body() body: any, @Req() req: any) {
    return { success: true, data: await this.service.handOver(id, body, req.user.id) };
  }

  @ApiOperation({ summary: 'Return a parcel to the courier' })
  @Post('parcels/:id/return')
  async ret(@Param('id', ParseUUIDPipe) id: string, @Body() body: { note?: string }, @Req() req: any) {
    return { success: true, data: await this.service.returnParcel(id, body?.note ?? null, req.user.id) };
  }

  @ApiOperation({ summary: 'Gate log book (last 7 days, or ?days=N up to 90)' })
  @Get('logbook')
  async logbook(@Query('days') days: string, @Req() req: any) {
    return { success: true, data: await this.service.listLog(req.user.id, Number(days) || 7) };
  }

  @ApiOperation({ summary: 'Add a log book entry (shift handover or note)' })
  @Post('logbook')
  async addLog(@Body() body: any, @Req() req: any) {
    return { success: true, data: await this.service.addLog(body, req.user.id) };
  }
}
