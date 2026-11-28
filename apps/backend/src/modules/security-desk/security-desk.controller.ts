import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SupabaseAuthGuard } from '@core/auth/supabase.guard';
import { TenantGuard } from '@core/tenant/tenant.guard';
import { SecurityDeskService } from './security-desk.service';

@ApiTags('Security desk')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, TenantGuard)
@Controller('security')
export class SecurityDeskController {
  constructor(private readonly service: SecurityDeskService) {}

  @ApiOperation({ summary: 'Raise an alert, dispute or SOS' })
  @Post('alerts')
  async raise(@Body() body: any, @Req() req: any) {
    return { success: true, data: await this.service.raiseAlert(body, req.user.id) };
  }

  @ApiOperation({ summary: 'Open alerts (or all from the last 90 days with ?scope=all)' })
  @Get('alerts')
  async alerts(@Query('scope') scope: string, @Req() req: any) {
    return { success: true, data: await this.service.listAlerts(req.user.id, scope === 'all' ? 'all' : 'open') };
  }

  @ApiOperation({ summary: 'Take up an alert' })
  @Post('alerts/:id/acknowledge')
  async ack(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return { success: true, data: await this.service.acknowledge(id, req.user.id) };
  }

  @ApiOperation({ summary: 'Close an alert' })
  @Post('alerts/:id/resolve')
  async resolve(@Param('id', ParseUUIDPipe) id: string, @Body() body: { note?: string }, @Req() req: any) {
    return { success: true, data: await this.service.resolve(id, body?.note ?? null, req.user.id) };
  }

  @ApiOperation({ summary: 'Announce a visit or drive (tells every resident)' })
  @Post('notices')
  async notice(@Body() body: any, @Req() req: any) {
    return { success: true, data: await this.service.createNotice(body, req.user.id) };
  }

  @ApiOperation({ summary: 'Upcoming and recent visit/drive notices' })
  @Get('notices')
  async notices() {
    return { success: true, data: await this.service.listNotices() };
  }

  @ApiOperation({ summary: 'Cancel a notice' })
  @Post('notices/:id/cancel')
  async cancel(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return { success: true, data: await this.service.cancelNotice(id, req.user.id) };
  }

  @ApiOperation({ summary: 'Flats to pick from (security and office)' })
  @Get('flat-options')
  async flats(@Req() req: any) {
    return { success: true, data: await this.service.flatOptions(req.user.id) };
  }
}
