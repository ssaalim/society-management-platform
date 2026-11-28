import { BadRequestException, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { sql } from 'drizzle-orm';
import { DRIZZLE_PROVIDER, DrizzleDB } from '@core/database/database.module';

/** Office, committee and gate staff. Residents cannot look up other people's vehicles. */
const ALLOWED = [
  'SUPER_ADMIN', 'SOCIETY_ADMIN', 'PRESIDENT', 'VICE_PRESIDENT', 'SECRETARY', 'JOINT_SECRETARY', 'TREASURER',
  'ACCOUNTANT', 'COMMITTEE_MEMBER', 'COMMITTEE', 'CULTURAL_SECRETARY', 'ESTATE_MANAGER', 'SECURITY_SUPERVISOR',
  'MAINTENANCE_INCHARGE',
];

const clean = (n: string | null) => (n || '').replace(/\s*\(.*\)$/, '').trim();

/**
 * Who does a vehicle belong to? Matches the number plate ignoring spaces, dashes and case (a partial number such
 * as the last four digits works), and also shows recent gate entries for numbers that are not registered.
 */
@Injectable()
export class VehicleLookupService {
  constructor(
    @Inject(DRIZZLE_PROVIDER) private readonly db: DrizzleDB,
    private readonly cls: ClsService,
  ) {}

  private get societyId(): string {
    const id = this.cls.get<string>('tenantId');
    if (!id) throw new BadRequestException('Society context is missing.');
    return id;
  }

  async lookup(query: string, userId: string) {
    const rows = (await this.db.execute(sql`
      select r.name from user_societies us join roles r on r.id = us.role_id
      where us.user_id = ${userId} and us.society_id = ${this.societyId}`)) as unknown as { name: string }[];
    if (!rows.some((r) => ALLOWED.includes(r.name))) throw new ForbiddenException('Only the office, committee and security can look up vehicles.');

    const q = (query || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (q.length < 3) throw new BadRequestException('Type at least 3 letters or digits of the number plate.');
    const like = `%${q}%`;

    const registered = (await this.db.execute(sql`
      select v.id, v.number, v.type, v.make, v.model,
        f.id as "flatId", coalesce(w.name || '-', '') || f.number as "flatLabel",
        ps.slot_number as "slot",
        (select array_agg(distinct u.name) from flat_owners fo join owners o on o.id = fo.owner_id join users u on u.id = o.user_id
          where fo.flat_id = f.id and fo.is_current) as owners,
        (select array_agg(distinct u.name) from flat_tenants ft join tenants t on t.id = ft.tenant_id join users u on u.id = t.user_id
          where ft.flat_id = f.id and ft.is_active) as tenants
      from vehicles v
      left join flats f on f.id = v.flat_id
      left join floors fl on fl.id = f.floor_id
      left join wings w on w.id = fl.wing_id
      left join parking_slots ps on ps.id = v.parking_slot_id
      where v.society_id = ${this.societyId}
        and regexp_replace(upper(v.number), '[^A-Z0-9]', '', 'g') like ${like}
      order by v.number
      limit 20`)) as unknown as any[];

    // Gate entries with this number in the last 90 days (registered or not).
    const gate = (await this.db.execute(sql`
      select v.id, v.vehicle_number as "vehicleNumber", v.name, v.type, v.status, v.entry_time as "entryTime", v.exit_time as "exitTime",
        coalesce(w.name || '-', '') || f.number as "flatLabel"
      from visitors v
      left join flats f on f.id = v.flat_id
      left join floors fl on fl.id = f.floor_id
      left join wings w on w.id = fl.wing_id
      where v.society_id = ${this.societyId} and v.vehicle_number is not null
        and regexp_replace(upper(v.vehicle_number), '[^A-Z0-9]', '', 'g') like ${like}
        and v.entry_time > now() - interval '90 days'
      order by v.entry_time desc
      limit 10`)) as unknown as any[];

    return {
      query: q,
      registered: registered.map((r) => ({
        id: r.id,
        number: r.number,
        type: r.type,
        makeModel: [r.make, r.model].filter(Boolean).join(' ') || null,
        flatId: r.flatId,
        flatLabel: r.flatLabel,
        parkingSlot: r.slot,
        owners: (r.owners || []).filter(Boolean).map(clean),
        tenants: (r.tenants || []).filter(Boolean).map(clean),
      })),
      recentGateEntries: gate.map((g) => ({ ...g, name: clean(g.name) })),
    };
  }
}
