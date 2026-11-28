import { Body, Controller, Delete, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SupabaseAuthGuard } from '@core/auth/supabase.guard';
import { PushService } from './push.service';

@ApiTags('Notifications')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('push')
export class PushController {
  constructor(private readonly push: PushService) {}

  @ApiOperation({ summary: "Register this phone's push token" })
  @Post('register')
  async register(@Body() body: { token: string; platform?: string; app?: string }, @Req() req: any) {
    return { success: true, data: await this.push.register(req.user.id, body) };
  }

  @ApiOperation({ summary: 'Stop push on this phone (sign out)' })
  @Delete('register')
  async unregister(@Body() body: { token: string }, @Req() req: any) {
    return { success: true, data: await this.push.unregister(req.user.id, body?.token) };
  }
}
