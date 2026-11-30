import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { and, desc, eq, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { DRIZZLE_PROVIDER, DrizzleDB } from '@core/database/database.module';
import { auditLogs, gateNotices, roles, securityAlerts, userSocieties, users } from '../../../database/schema';
import { NotificationService } from '../notification/notification.service';

const OFFICE = ['SUPER_ADMIN', 'SOCIETY_ADMIN', 'PRESIDENT', 'VICE_PRESIDENT', 'SECRETARY', 'JOINT_SECRETARY', 'TREASURER', 'ACCOUNTANT', 'ESTATE_MANAGER'];
const COMMITTEE = ['COMMITTEE_MEMBER', 'COMMITTEE', 'CULTURAL_SECRETARY', 'MAINTENANCE_INCHARGE'];
const SECURITY = ['SECURITY_SUPERVISOR'];
const RESIDENTS = ['OWNER', 'CO_OWNER', 'TENANT', 'FAMILY_MEMBER', 'MEMBER'];
/** May raise alerts and notices, and see/handle alerts. */
const STAFF = [...OFFICE, ...COMMITTEE, ...SECURITY];
/** Told about every alert. */
const RESPONDERS = [...OFFICE, ...COMMITTEE, ...SECURITY];

export const alertSchema = z.object({
  kind: z.enum(['ALERT', 'DISPUTE', 'SOS']),
  severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
  title: z.string().trim().min(1, 'Say what is happening.').max(200),
  details: z.string().trim().max(3000).nullable().default(null),
  flatId: z.string().uuid().nullable().default(null),
  location: z.string().trim().max(150).nullable().default(null),
  peopleInvolved: z.string().trim().max(300).nullable().default(null),
  /** Tell every resident too (fire, gas leak, evacuation). SOS always tells the office, committee and security. */
  notifyResidents: z.boolean().default(false),
});
export const noticeSchema = z
  .object({
    kind: z.enum(['GOVT_VISIT', 'HOSPITAL_DRIVE', 'MEDICAL_CAMP', 'BLOOD_DRIVE', 'OTHER']),
    title: z.string().trim().min(1, 'Give the notice a title.').max(200),
    details: z.string().trim().max(3000).nullable().default(null),
    location: z.string().trim().max(150).nullable().default(null),
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }).nullable().default(null),
    sudden: z.boolean().default(false),
  })
  .refine((d) => !d.endsAt || new Date(d.endsAt) > new Date(d.startsAt), { message: 'The end must be after the start.', path: ['endsAt'] });

const KIND_LABEL: Record<string, string> = {
  GOVT_VISIT: 'Government department visit',
  HOSPITAL_DRIVE: 'Hospital drive',
  MEDICAL_CAMP: 'Medical camp',
  BLOOD_DRIVE: 'Blood donation drive',
  OTHER: 'Notice',
};
const fmt = (d: Date) => d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Alerts, disputes and SOS raised at the gate, and notices about visits and drives. */
@Injectable()
export class SecurityDeskService {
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

  private async role(userId: string) {
    const [row] = await this.db
      .select({ role: roles.name })
      .from(userSocieties)
      .innerJoin(roles, eq(roles.id, userSocieties.roleId))
      .where(and(eq(userSocieties.userId, userId), eq(userSocieties.societyId, this.societyId)));
    return row?.role || '';
  }

  private async assertStaff(userId: string) {
    const role = await this.role(userId);
    if (!STAFF.includes(role)) throw new ForbiddenException('Only security, the office and the committee can do this.');
    return role;
  }

  private async audit(userId: string, action: string, entityId: string, newValues: any = null) {
    await this.db.insert(auditLogs).values({ societyId: this.societyId, userId, action, entityName: 'security', entityId, newValues } as any).catch(() => undefined);
  }

  // ---------------------------------------------------------------- alerts, disputes, SOS

  async raiseAlert(body: unknown, userId: string) {
    await this.assertStaff(userId);
    const dto = alertSchema.parse(body);
    let flatLabel: string | null = null;
    if (dto.flatId) {
      const [f] = await this.db.execute(sql`
        select coalesce(w.name || '-', '') || f.number as label from flats f
        left join floors fl on fl.id = f.floor_id left join wings w on w.id = fl.wing_id
        where f.id = ${dto.flatId} and f.society_id = ${this.societyId}`) as unknown as { label: string }[];
      if (!f) throw new BadRequestException('That flat is not part of this society.');
      flatLabel = f.label;
    }
    const severity = dto.kind === 'SOS' ? 'CRITICAL' : dto.severity;
    const [row] = await this.db
      .insert(securityAlerts)
      .values({ ...dto, severity, societyId: this.societyId, raisedBy: userId })
      .returning();
    await this.audit(userId, `SECURITY_${dto.kind}_RAISED`, row.id, { title: dto.title, severity });

    const where = [flatLabel ? `Flat ${flatLabel}` : null, dto.location].filter(Boolean).join(', ');
    const head = dto.kind === 'SOS' ? '🚨 SOS' : dto.kind === 'DISPUTE' ? 'Dispute reported' : `Security alert (${severity.toLowerCase()})`;
    const text = `${dto.title}${where ? ` at ${where}` : ''}.${dto.details ? ` ${dto.details}` : ''}`.slice(0, 900);
    // SOS rings as a full-screen alert; other alerts are ordinary notifications.
    const popup = dto.kind === 'SOS' ? ({ kind: 'SOS', id: row.id } as const) : undefined;
    await this.notifications.notifyRoles(RESPONDERS, `${head}: ${dto.title}`.slice(0, 200), text, popup);
    if (dto.notifyResidents) await this.notifications.notifyRoles(RESIDENTS, `${head}: ${dto.title}`.slice(0, 200), text, popup);
    return this.alert(row.id);
  }

  async listAlerts(userId: string, scope: 'open' | 'all') {
    await this.assertStaff(userId);
    const rows = await this.db
      .select({
        a: securityAlerts,
        raisedByName: sql<string | null>`(select u.name from users u where u.id = ${securityAlerts.raisedBy})`,
        acknowledgedByName: sql<string | null>`(select u.name from users u where u.id = ${securityAlerts.acknowledgedBy})`,
        resolvedByName: sql<string | null>`(select u.name from users u where u.id = ${securityAlerts.resolvedBy})`,
        flatLabel: sql<string | null>`(select coalesce(w.name || '-', '') || f.number from flats f left join floors fl on fl.id = f.floor_id left join wings w on w.id = fl.wing_id where f.id = ${securityAlerts.flatId})`,
      })
      .from(securityAlerts)
      .where(
        and(
          eq(securityAlerts.societyId, this.societyId),
          scope === 'open' ? inArray(securityAlerts.status, ['OPEN', 'ACKNOWLEDGED']) : gte(securityAlerts.createdAt, new Date(Date.now() - 90 * 86400_000)),
        ),
      )
      .orderBy(sql`case ${securityAlerts.status} when 'OPEN' then 0 when 'ACKNOWLEDGED' then 1 else 2 end`, desc(securityAlerts.createdAt))
      .limit(200);
    const clean = (n: string | null) => (n ? n.replace(/\s*\(.*\)$/, '') : n);
    return rows.map((r) => ({
      ...r.a,
      flatLabel: r.flatLabel,
      raisedByName: clean(r.raisedByName),
      acknowledgedByName: clean(r.acknowledgedByName),
      resolvedByName: clean(r.resolvedByName),
    }));
  }

  private async alert(id: string) {
    const [row] = await this.db.select().from(securityAlerts).where(and(eq(securityAlerts.id, id), eq(securityAlerts.societyId, this.societyId)));
    if (!row) throw new NotFoundException('Alert not found.');
    return row;
  }

  async acknowledge(id: string, userId: string) {
    await this.assertStaff(userId);
    const [row] = await this.db
      .update(securityAlerts)
      .set({ status: 'ACKNOWLEDGED', acknowledgedBy: userId, acknowledgedAt: new Date() })
      .where(and(eq(securityAlerts.id, id), eq(securityAlerts.societyId, this.societyId), eq(securityAlerts.status, 'OPEN')))
      .returning();
    if (!row) throw new ConflictException('This alert has already been taken up or closed.');
    await this.audit(userId, 'SECURITY_ALERT_ACK', id);
    return row;
  }

  async resolve(id: string, note: string | null, userId: string) {
    await this.assertStaff(userId);
    const a = await this.alert(id);
    if (a.status === 'RESOLVED') throw new ConflictException('This alert is already closed.');
    const [row] = await this.db
      .update(securityAlerts)
      .set({ status: 'RESOLVED', resolvedBy: userId, resolvedAt: new Date(), resolutionNote: note?.trim() || null, acknowledgedBy: a.acknowledgedBy || userId, acknowledgedAt: a.acknowledgedAt || new Date() })
      .where(eq(securityAlerts.id, id))
      .returning();
    await this.audit(userId, 'SECURITY_ALERT_RESOLVED', id, { note });
    if (a.raisedBy && a.raisedBy !== userId) {
      await this.notifications.createInAppNotification({
        societyId: this.societyId,
        recipientUserId: a.raisedBy,
        title: `Closed: ${a.title}`.slice(0, 200),
        body: note?.trim() ? `Resolution: ${note.trim()}` : 'The alert you raised has been closed.',
      });
    }
    return row;
  }

  // ---------------------------------------------------------------- notices (visits, drives)

  async createNotice(body: unknown, userId: string) {
    await this.assertStaff(userId);
    const dto = noticeSchema.parse(body);
    const [row] = await this.db
      .insert(gateNotices)
      .values({ ...dto, startsAt: new Date(dto.startsAt), endsAt: dto.endsAt ? new Date(dto.endsAt) : null, societyId: this.societyId, createdBy: userId })
      .returning();
    await this.audit(userId, 'GATE_NOTICE_CREATE', row.id, { kind: dto.kind, title: dto.title });
    const when = `${fmt(row.startsAt)}${row.endsAt ? ` to ${fmt(row.endsAt)}` : ''}`;
    await this.notifications.notifyRoles(
      [...RESIDENTS, ...RESPONDERS],
      `${dto.sudden ? 'Now: ' : ''}${KIND_LABEL[dto.kind]}: ${dto.title}`.slice(0, 200),
      `${when}${dto.location ? ` at ${dto.location}` : ''}.${dto.details ? ` ${dto.details}` : ''}`.slice(0, 900),
      { kind: 'NOTICE', id: row.id },
    );
    return row;
  }

  /** Upcoming and recent notices; everyone in the society can see these. */
  async listNotices() {
    const rows = await this.db
      .select({ n: gateNotices, createdByName: users.name })
      .from(gateNotices)
      .leftJoin(users, eq(users.id, gateNotices.createdBy))
      .where(
        and(
          eq(gateNotices.societyId, this.societyId),
          isNull(gateNotices.cancelledAt),
          or(gte(gateNotices.endsAt, new Date(Date.now() - 86400_000)), and(isNull(gateNotices.endsAt), gte(gateNotices.startsAt, new Date(Date.now() - 2 * 86400_000)))),
        ),
      )
      .orderBy(gateNotices.startsAt)
      .limit(50);
    return rows.map((r) => ({ ...r.n, kindLabel: KIND_LABEL[r.n.kind] || r.n.kind, createdByName: r.createdByName ? r.createdByName.replace(/\s*\(.*\)$/, '') : null }));
  }

  async cancelNotice(id: string, userId: string) {
    await this.assertStaff(userId);
    const [row] = await this.db
      .update(gateNotices)
      .set({ cancelledAt: new Date() })
      .where(and(eq(gateNotices.id, id), eq(gateNotices.societyId, this.societyId), isNull(gateNotices.cancelledAt)))
      .returning();
    if (!row) throw new NotFoundException('Notice not found.');
    await this.audit(userId, 'GATE_NOTICE_CANCEL', id);
    await this.notifications.notifyRoles([...RESIDENTS, ...RESPONDERS], `Cancelled: ${row.title}`.slice(0, 200), `The ${KIND_LABEL[row.kind]?.toLowerCase() || 'notice'} planned for ${fmt(row.startsAt)} is cancelled.`);
    return row;
  }

  /** Flats to pick from when raising an alert (staff only). */
  async flatOptions(userId: string) {
    await this.assertStaff(userId);
    const rows = (await this.db.execute(sql`
      select f.id, coalesce(w.name || '-', '') || f.number as label from flats f
      left join floors fl on fl.id = f.floor_id left join wings w on w.id = fl.wing_id
      where f.society_id = ${this.societyId} and f.deleted_at is null`)) as unknown as { id: string; label: string }[];
    return rows.sort((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true }));
  }
}

