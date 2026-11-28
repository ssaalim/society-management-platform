import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { randomInt } from 'crypto';
import { and, desc, eq, gte, inArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { DRIZZLE_PROVIDER, DrizzleDB } from '@core/database/database.module';
import { auditLogs, gateLogbook, gateParcels, roles, userSocieties } from '../../../database/schema';
import { NotificationService } from '../notification/notification.service';

const STAFF = [
  'SUPER_ADMIN', 'SOCIETY_ADMIN', 'PRESIDENT', 'VICE_PRESIDENT', 'SECRETARY', 'JOINT_SECRETARY', 'TREASURER', 'ACCOUNTANT',
  'ESTATE_MANAGER', 'COMMITTEE_MEMBER', 'COMMITTEE', 'CULTURAL_SECRETARY', 'MAINTENANCE_INCHARGE', 'SECURITY_SUPERVISOR',
];

export const parcelSchema = z.object({
  flatId: z.string().uuid(),
  carrier: z.string().trim().max(60).nullable().default(null),
  description: z.string().trim().max(200).nullable().default(null),
  recipientName: z.string().trim().max(120).nullable().default(null),
});
export const handoverSchema = z.object({
  code: z.string().trim().regex(/^\d{4}$/, 'Enter the 4-digit pickup code.'),
  collectedByName: z.string().trim().max(120).nullable().default(null),
});
export const logSchema = z.object({
  kind: z.enum(['HANDOVER', 'NOTE']).default('NOTE'),
  text: z.string().trim().min(1, 'Write something.').max(3000),
});

const clean = (n: string | null) => (n ? n.replace(/\s*\(.*\)$/, '') : n);
const flatLabelSql = sql<string>`(select coalesce(w.name || '-', '') || f.number from flats f left join floors fl on fl.id = f.floor_id left join wings w on w.id = fl.wing_id where f.id = ${gateParcels.flatId})`;

/** Parcels held at the gate, and the gate log book (shift handover notes). */
@Injectable()
export class GateOpsService {
  constructor(
    @Inject(DRIZZLE_PROVIDER) private readonly db: DrizzleDB,
    private readonly cls: ClsService,
    private readonly notifications: NotificationService,
  ) {}

  private get societyId(): string {
    const id = this.cls.get<string>('tenantId');
    if (!id) throw new BadRequestException('Society context is missing.');
    return id;
  }

  private async assertStaff(userId: string) {
    const [row] = await this.db
      .select({ role: roles.name })
      .from(userSocieties)
      .innerJoin(roles, eq(roles.id, userSocieties.roleId))
      .where(and(eq(userSocieties.userId, userId), eq(userSocieties.societyId, this.societyId)));
    if (!row || !STAFF.includes(row.role)) throw new ForbiddenException('Only security and the office can do this.');
  }

  private async myFlats(userId: string): Promise<string[]> {
    const rows = (await this.db.execute(sql`
      select fo.flat_id as "flatId" from owners o join flat_owners fo on fo.owner_id = o.id and fo.is_current
      where o.user_id = ${userId} and o.society_id = ${this.societyId}
      union
      select ft.flat_id from tenants t join flat_tenants ft on ft.tenant_id = t.id and ft.is_active
      where t.user_id = ${userId} and t.society_id = ${this.societyId}`)) as unknown as { flatId: string }[];
    return rows.map((r) => r.flatId);
  }

  private async residentsOf(flatId: string): Promise<string[]> {
    const rows = (await this.db.execute(sql`
      select o.user_id as "userId" from owners o join flat_owners fo on fo.owner_id = o.id and fo.is_current where fo.flat_id = ${flatId} and o.user_id is not null
      union
      select t.user_id from tenants t join flat_tenants ft on ft.tenant_id = t.id and ft.is_active where ft.flat_id = ${flatId} and t.user_id is not null`)) as unknown as { userId: string }[];
    return rows.map((r) => r.userId);
  }

  private async audit(userId: string, action: string, entityId: string, newValues: any = null) {
    await this.db.insert(auditLogs).values({ societyId: this.societyId, userId, action, entityName: 'gate', entityId, newValues } as any).catch(() => undefined);
  }

  // ---------------------------------------------------------------- parcels

  async logParcel(body: unknown, userId: string) {
    await this.assertStaff(userId);
    const dto = parcelSchema.parse(body);
    const [flat] = (await this.db.execute(sql`select id from flats where id = ${dto.flatId} and society_id = ${this.societyId}`)) as unknown as { id: string }[];
    if (!flat) throw new BadRequestException('That flat is not part of this society.');
    const code = String(randomInt(0, 10000)).padStart(4, '0');
    const [row] = await this.db.insert(gateParcels).values({ ...dto, societyId: this.societyId, pickupCode: code, receivedBy: userId }).returning();
    await this.audit(userId, 'PARCEL_RECEIVED', row.id, { flatId: dto.flatId, carrier: dto.carrier });
    const what = [dto.carrier, dto.description].filter(Boolean).join(' – ') || 'A parcel';
    for (const u of await this.residentsOf(dto.flatId)) {
      await this.notifications.createInAppNotification({
        societyId: this.societyId,
        recipientUserId: u,
        title: `Parcel at the gate: ${what}`.slice(0, 200),
        body: `${dto.recipientName ? `For ${dto.recipientName}. ` : ''}Pickup code ${code}. Show it to security when you collect it.`,
      });
    }
    return this.parcel(row.id, false);
  }

  private async parcel(id: string, staff: boolean) {
    const [r] = await this.db
      .select({ p: gateParcels, flatLabel: flatLabelSql, receivedByName: sql<string | null>`(select u.name from users u where u.id = ${gateParcels.receivedBy})` })
      .from(gateParcels)
      .where(and(eq(gateParcels.id, id), eq(gateParcels.societyId, this.societyId)));
    if (!r) throw new NotFoundException('Parcel not found.');
    return this.shape(r, staff);
  }

  /** Staff never see the pickup code; residents do (it is their proof at the gate). */
  private shape(r: { p: typeof gateParcels.$inferSelect; flatLabel: string; receivedByName?: string | null }, showCode: boolean) {
    const { pickupCode, ...rest } = r.p;
    return { ...rest, flatLabel: r.flatLabel, receivedByName: clean(r.receivedByName ?? null), ...(showCode ? { pickupCode } : {}) };
  }

  async listParcels(userId: string, scope: 'gate' | 'recent') {
    await this.assertStaff(userId);
    const rows = await this.db
      .select({ p: gateParcels, flatLabel: flatLabelSql, receivedByName: sql<string | null>`(select u.name from users u where u.id = ${gateParcels.receivedBy})` })
      .from(gateParcels)
      .where(
        and(
          eq(gateParcels.societyId, this.societyId),
          scope === 'gate' ? eq(gateParcels.status, 'AT_GATE') : gte(gateParcels.receivedAt, new Date(Date.now() - 30 * 86400_000)),
        ),
      )
      .orderBy(desc(gateParcels.receivedAt))
      .limit(300);
    return rows.map((r) => this.shape(r, false));
  }

  async myParcels(userId: string) {
    const flats = await this.myFlats(userId);
    if (!flats.length) return [];
    const rows = await this.db
      .select({ p: gateParcels, flatLabel: flatLabelSql })
      .from(gateParcels)
      .where(
        and(
          eq(gateParcels.societyId, this.societyId),
          inArray(gateParcels.flatId, flats),
          or(eq(gateParcels.status, 'AT_GATE'), gte(gateParcels.receivedAt, new Date(Date.now() - 14 * 86400_000))),
        ),
      )
      .orderBy(desc(gateParcels.receivedAt))
      .limit(50);
    return rows.map((r) => this.shape(r, r.p.status === 'AT_GATE'));
  }

  async handOver(id: string, body: unknown, userId: string) {
    await this.assertStaff(userId);
    const dto = handoverSchema.parse(body);
    const [p] = await this.db.select().from(gateParcels).where(and(eq(gateParcels.id, id), eq(gateParcels.societyId, this.societyId)));
    if (!p) throw new NotFoundException('Parcel not found.');
    if (p.status !== 'AT_GATE') throw new ConflictException('This parcel has already been handed over or returned.');
    if (p.pickupCode !== dto.code) throw new BadRequestException('That pickup code is not right for this parcel.');
    await this.db
      .update(gateParcels)
      .set({ status: 'COLLECTED', collectedByName: dto.collectedByName, handedBy: userId, closedAt: new Date() })
      .where(and(eq(gateParcels.id, id), eq(gateParcels.status, 'AT_GATE')));
    await this.audit(userId, 'PARCEL_COLLECTED', id, { by: dto.collectedByName });
    return this.parcel(id, false);
  }

  async returnParcel(id: string, note: string | null, userId: string) {
    await this.assertStaff(userId);
    const [row] = await this.db
      .update(gateParcels)
      .set({ status: 'RETURNED', note: note?.trim().slice(0, 300) || null, handedBy: userId, closedAt: new Date() })
      .where(and(eq(gateParcels.id, id), eq(gateParcels.societyId, this.societyId), eq(gateParcels.status, 'AT_GATE')))
      .returning();
    if (!row) throw new ConflictException('This parcel is not at the gate.');
    await this.audit(userId, 'PARCEL_RETURNED', id, { note });
    for (const u of await this.residentsOf(row.flatId)) {
      await this.notifications.createInAppNotification({
        societyId: this.societyId,
        recipientUserId: u,
        title: `Parcel returned: ${row.carrier || 'parcel'}`.slice(0, 200),
        body: note?.trim() ? `Security returned it to the courier: ${note.trim()}` : 'Security returned it to the courier.',
      });
    }
    return this.parcel(id, false);
  }

  // ---------------------------------------------------------------- log book

  async addLog(body: unknown, userId: string) {
    await this.assertStaff(userId);
    const dto = logSchema.parse(body);
    const [row] = await this.db.insert(gateLogbook).values({ ...dto, societyId: this.societyId, authorId: userId }).returning();
    return row;
  }

  async listLog(userId: string, days = 7) {
    await this.assertStaff(userId);
    const rows = await this.db
      .select({ l: gateLogbook, authorName: sql<string | null>`(select u.name from users u where u.id = ${gateLogbook.authorId})` })
      .from(gateLogbook)
      .where(and(eq(gateLogbook.societyId, this.societyId), gte(gateLogbook.createdAt, new Date(Date.now() - Math.min(days, 90) * 86400_000))))
      .orderBy(desc(gateLogbook.createdAt))
      .limit(300);
    return rows.map((r) => ({ ...r.l, authorName: clean(r.authorName) }));
  }
}
