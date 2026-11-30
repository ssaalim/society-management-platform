import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { sql } from 'drizzle-orm';
import { DRIZZLE_PROVIDER, DrizzleDB } from '@core/database/database.module';

/**
 * How a person is linked to a flat:
 * - OWNER_RESIDENT: owns it and nobody rents it (they live there, or it is empty);
 * - OWNER_LET: owns it and it is rented out (they still pay its bills; the tenant gets gate pop-ups);
 * - TENANT: rents it.
 */
export type FlatRelation = 'OWNER_RESIDENT' | 'OWNER_LET' | 'TENANT';

export interface MyFlat {
  flatId: string;
  flatLabel: string;
  relation: FlatRelation;
}

/**
 * Who lives in or owns which flat, always inside the society of the current request (x-tenant-id). One place for
 * "my flats" (several flats, rented-out flats) and for "who gets the gate pop-up for this flat" (the tenant when the
 * flat is rented, otherwise the owners), so every module answers these the same way and never crosses societies.
 */
@Injectable()
export class ResidencyService {
  constructor(
    @Inject(DRIZZLE_PROVIDER) private readonly db: DrizzleDB,
    private readonly cls: ClsService,
  ) {}

  private get societyId(): string {
    const id = this.cls.get<string>('tenantId');
    if (!id) throw new BadRequestException('Society context is missing.');
    return id;
  }

  /** The user's flats in this society, with how they are linked to each, ordered by flat. */
  async flatsOf(userId: string, societyId = this.societyId): Promise<MyFlat[]> {
    const rows = (await this.db.execute(sql`
      with mine as (
        select fo.flat_id, 'OWNER' as rel from owners o
          join flat_owners fo on fo.owner_id = o.id and fo.is_current
          where o.user_id = ${userId} and o.society_id = ${societyId}
        union
        select ft.flat_id, 'TENANT' from tenants t
          join flat_tenants ft on ft.tenant_id = t.id and ft.is_active
          where t.user_id = ${userId} and t.society_id = ${societyId} and ft.society_id = ${societyId}
      )
      select f.id as "flatId", coalesce(w.name || '-', '') || f.number as "flatLabel",
        case
          when bool_or(m.rel = 'TENANT') then 'TENANT'
          when exists (select 1 from flat_tenants x where x.flat_id = f.id and x.is_active and x.society_id = ${societyId}) then 'OWNER_LET'
          else 'OWNER_RESIDENT'
        end as "relation"
      from mine m
      join flats f on f.id = m.flat_id and f.society_id = ${societyId} and f.deleted_at is null
      left join floors fl on fl.id = f.floor_id
      left join wings w on w.id = fl.wing_id
      group by f.id, w.name, f.number
      order by w.name nulls first, f.number
    `)) as unknown as MyFlat[];
    return rows;
  }

  async flatIdsOf(userId: string, societyId = this.societyId): Promise<string[]> {
    return (await this.flatsOf(userId, societyId)).map((f) => f.flatId);
  }

  /**
   * Flats where the user is the one at home: owner-occupied and rented flats, but not flats they own and have let out.
   * Visitors, walk-in approvals and parcels go by these, so a landlord never sees or decides for their tenant's gate.
   */
  async homeFlatIdsOf(userId: string, societyId = this.societyId): Promise<string[]> {
    return (await this.flatsOf(userId, societyId)).filter((f) => f.relation !== 'OWNER_LET').map((f) => f.flatId);
  }

  /** True when the user owns or rents this flat in this society. */
  async isMine(userId: string, flatId: string, societyId = this.societyId): Promise<boolean> {
    return (await this.flatIdsOf(userId, societyId)).includes(flatId);
  }

  /** True when the flat exists in this society (guards against ids from another society). */
  async flatInSociety(flatId: string, societyId = this.societyId): Promise<boolean> {
    const rows = (await this.db.execute(
      sql`select 1 from flats where id = ${flatId} and society_id = ${societyId} and deleted_at is null`,
    )) as unknown as unknown[];
    return rows.length > 0;
  }

  /**
   * The people who live in the flat and decide at the gate: its active tenants when it is rented out, otherwise its
   * current owners. Used for walk-in approvals, parcels and other gate pop-ups.
   */
  async occupantsOf(flatId: string, societyId = this.societyId): Promise<string[]> {
    const tenants = (await this.db.execute(sql`
      select distinct t.user_id as "userId" from tenants t
        join flat_tenants ft on ft.tenant_id = t.id and ft.is_active
        where ft.flat_id = ${flatId} and ft.society_id = ${societyId} and t.society_id = ${societyId} and t.user_id is not null
    `)) as unknown as { userId: string }[];
    if (tenants.length) return tenants.map((r) => r.userId);
    const owners = (await this.db.execute(sql`
      select distinct o.user_id as "userId" from owners o
        join flat_owners fo on fo.owner_id = o.id and fo.is_current
        where fo.flat_id = ${flatId} and o.society_id = ${societyId} and o.user_id is not null
    `)) as unknown as { userId: string }[];
    return owners.map((r) => r.userId);
  }

  /** Everyone linked to the flat (owners and tenants), e.g. for notices that concern the flat itself. */
  async everyoneAt(flatId: string, societyId = this.societyId): Promise<string[]> {
    const rows = (await this.db.execute(sql`
      select o.user_id as "userId" from owners o join flat_owners fo on fo.owner_id = o.id and fo.is_current
        where fo.flat_id = ${flatId} and o.society_id = ${societyId} and o.user_id is not null
      union
      select t.user_id from tenants t join flat_tenants ft on ft.tenant_id = t.id and ft.is_active
        where ft.flat_id = ${flatId} and ft.society_id = ${societyId} and t.society_id = ${societyId} and t.user_id is not null
    `)) as unknown as { userId: string }[];
    return rows.map((r) => r.userId);
  }
}
