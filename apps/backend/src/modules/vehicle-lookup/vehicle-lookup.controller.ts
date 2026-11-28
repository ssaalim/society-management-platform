import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SupabaseAuthGuard } from '@core/auth/supabase.guard';
import { TenantGuard } from '@core/tenant/tenant.guard';
import { VehicleLookupService } from './vehicle-lookup.service';

@ApiTags('Vehicles')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, TenantGuard)
@Controller('vehicles')
export class VehicleLookupController {
  constructor(private readonly service: VehicleLookupService) {}

  @ApiOperation({ summary: 'Find which flat a vehicle belongs to (office, committee and gate staff)' })
  @Get('lookup')
  async lookup(@Query('q') q: string, @Req() req: any) {
    return { success: true, data: await this.service.lookup(q, req.user.id) };
  }
}
