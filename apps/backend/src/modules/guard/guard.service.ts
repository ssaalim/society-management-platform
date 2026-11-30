import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { createHash, randomBytes, randomInt, randomUUID } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { DRIZZLE_PROVIDER, DrizzleDB } from '@core/database/database.module';
import { auditLogs, gateDevices, roles, societies, staff, userSocieties, users } from '../../../database/schema';
import { AuthService } from '../auth/auth.service';
import { GRACE_MIN, currentShift, shiftLabel, validTime } from './shift';

/** Staff roles that are security guards. */
export const GUARD_STAFF_ROLES = ['SECURITY', 'SECURITY_GUARD', 'GUARD', 'SECURITY_SUPERVISOR'];
/** Who manages guards and gate devices from the portal. */
const MANAGERS = ['SUPER_ADMIN', 'SOCIETY_ADMIN', 'PRESIDENT', 'VICE_PRESIDENT', 'SECRETARY', 'JOINT_SECRETARY', 'ESTATE_MANAGER'];
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const normalise = (code: string) => (code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const MAX_PIN_FAILS = 5;
const LOCK_MIN = 15;
const WEAK_PINS = new Set(['1234', '4321', '0123', '2345', '3456', '4567', '5678', '6789', '9876', '1212', '1122', '2580', '1004', '2000']);

/**
 * Security guards on shared gate devices. The office pairs a device once (short code), sets each guard's duty time
 * and PIN; on a paired device a guard signs in with the PIN, only while on duty, and the session ends with the shift.
 * Each guard is linked to an account (made on first use) holding the SECURITY_SUPERVISOR role in the society, so all
 * gate actions are recorded against that guard.
 */
@Injectable()
export class GuardService {
  constructor(
    @Inject(DRIZZLE_PROVIDER) private readonly db: DrizzleDB,
    private readonly cls: ClsService,
    private readonly auth: AuthService,
  ) {}

  private get societyId(): string {
    const id = this.cls.get<string>('tenantId');
    if (!id) throw new BadRequestException('Society context is missing.');
    return id;
  }

  private async assertManager(userId: string) {
    const [row] = await this.db
      .select({ role: roles.name })
      .from(userSocieties)
      .innerJoin(roles, eq(roles.id, userSocieties.roleId))
      .where(and(eq(userSocieties.userId, userId), eq(userSocieties.societyId, this.societyId)));
    if (!row || !MANAGERS.includes(row.role)) throw new ForbiddenException('Only the society office can manage guards and gate devices.');
  }

  private async audit(societyId: string, userId: string | null, action: string, entityId: string, newValues: any = null) {
    await this.db.insert(auditLogs).values({ societyId, userId, action, entityName: 'guards', entityId, newValues } as any).catch(() => undefined);
  }

  // ---------------------------------------------------------------- office: guards

  async listGuards(userId: string) {
    await this.assertManager(userId);
    const rows = await this.db
      .select()
      .from(staff)
      .where(and(eq(staff.societyId, this.societyId), inArray(staff.role, GUARD_STAFF_ROLES)))
      .orderBy(staff.name);
    return rows.map((g) => ({
      id: g.id,
      name: g.name,
      mobile: g.mobile,
      role: g.role,
      shiftStart: g.shiftStart,
      shiftEnd: g.shiftEnd,
      shiftDays: g.shiftDays,
      shiftLabel: shiftLabel(g.shiftStart, g.shiftEnd, g.shiftDays),
      onDuty: !!currentShift(g.shiftStart, g.shiftEnd, g.shiftDays),
      hasPin: !!g.pinHash,
      locked: !!g.pinLockedUntil && g.pinLockedUntil > new Date(),
    }));
  }

  private async guard(staffId: string, societyId = this.societyId) {
    const [g] = await this.db.select().from(staff).where(and(eq(staff.id, staffId), eq(staff.societyId, societyId)));
    if (!g || !GUARD_STAFF_ROLES.includes(g.role)) throw new NotFoundException('Security guard not found.');
    return g;
  }

  async setShift(staffId: string, dto: { shiftStart: string | null; shiftEnd: string | null; shiftDays: string | null }, userId: string) {
    await this.assertManager(userId);
    await this.guard(staffId);
    const clear = !dto.shiftStart && !dto.shiftEnd;
    if (!clear && (!validTime(dto.shiftStart) || !validTime(dto.shiftEnd))) throw new BadRequestException('Use 24-hour times like 08:00 and 20:00.');
    const days = (dto.shiftDays || '')
      .split(',')
      .map((d) => d.trim().toUpperCase())
      .filter((d) => ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].includes(d));
    await this.db
      .update(staff)
      .set({ shiftStart: clear ? null : dto.shiftStart, shiftEnd: clear ? null : dto.shiftEnd, shiftDays: days.length ? days.join(',') : null, updatedAt: new Date() })
      .where(eq(staff.id, staffId));
    await this.audit(this.societyId, userId, 'GUARD_SHIFT_SET', staffId, dto);
    return this.listGuards(userId);
  }

  /** Makes a new 4-digit PIN (shown once to the office, who tells the guard) and clears any lock-out. */
  async resetPin(staffId: string, userId: string) {
    await this.assertManager(userId);
    const g = await this.guard(staffId);
    const pin = String(randomInt(0, 10000)).padStart(4, '0');
    await this.db.update(staff).set({ pinHash: bcrypt.hashSync(pin, 10), pinFailed: 0, pinLockedUntil: null, updatedAt: new Date() }).where(eq(staff.id, g.id));
    await this.audit(this.societyId, userId, 'GUARD_PIN_RESET', staffId);
    return { pin, name: g.name };
  }

  // ---------------------------------------------------------------- residents: who is on duty

  /**
   * Guards on duty now by their duty time, for everyone in the society (resident app, Security tab): name, shift,
   * and whether they have signed in at a gate device this shift. Their phone number is shared only while on duty.
   */
  async onDuty() {
    const rows = await this.db
      .select()
      .from(staff)
      .where(and(eq(staff.societyId, this.societyId), inArray(staff.role, GUARD_STAFF_ROLES)))
      .orderBy(staff.name);
    const now = new Date();
    const on = rows.map((g) => ({ g, shift: currentShift(g.shiftStart, g.shiftEnd, g.shiftDays, now) })).filter((x) => x.shift);
    const userIds = on.map((x) => x.g.userId).filter((x): x is string => !!x);
    const signIns = userIds.length
      ? await this.db
          .select({ userId: auditLogs.userId, at: auditLogs.createdAt, values: auditLogs.newValues })
          .from(auditLogs)
          .where(and(eq(auditLogs.societyId, this.societyId), eq(auditLogs.action, 'GUARD_DEVICE_SIGN_IN'), inArray(auditLogs.userId, userIds)))
      : [];
    return on.map(({ g, shift }) => {
      const since = shift!.start.getTime() - GRACE_MIN * 60_000;
      const last = signIns
        .filter((s) => s.userId === g.userId && new Date(s.at as any).getTime() >= since)
        .sort((a, b) => new Date(b.at as any).getTime() - new Date(a.at as any).getTime())[0];
      return {
        staffId: g.id,
        name: (g.name || '').replace(/\s*\(.*\)$/, '').trim(),
        shiftLabel: shiftLabel(g.shiftStart, g.shiftEnd, null),
        until: shift!.end,
        mobile: g.mobile || null,
        signedInAt: last ? last.at : null,
        gate: last ? ((last.values as any)?.device as string) || null : null,
      };
    });
  }

  // ---------------------------------------------------------------- guard: own PIN

  /** The guard record linked to the signed-in account in this society, if any. */
  async myGuard(userId: string) {
    const [g] = await this.db.select().from(staff).where(and(eq(staff.userId, userId), eq(staff.societyId, this.societyId)));
    if (!g || !GUARD_STAFF_ROLES.includes(g.role)) return null;
    return { staffId: g.id, name: g.name, hasPin: !!g.pinHash, shiftLabel: shiftLabel(g.shiftStart, g.shiftEnd, g.shiftDays) };
  }

  /**
   * A guard changes their own PIN: the current PIN is required (wrong ones count towards the same lock-out as
   * sign-in), and the new one must be 4 digits and not an easy one to guess.
   */
  async changeMyPin(userId: string, dto: { currentPin: string; newPin: string }) {
    const [g] = await this.db.select().from(staff).where(and(eq(staff.userId, userId), eq(staff.societyId, this.societyId)));
    if (!g || !GUARD_STAFF_ROLES.includes(g.role)) throw new ForbiddenException('Only security guards have a gate PIN.');
    if (!g.pinHash) throw new ForbiddenException('No PIN set for you yet. Ask the society office.');
    if (g.pinLockedUntil && g.pinLockedUntil > new Date()) throw new ForbiddenException('Too many wrong PINs. Try again in a few minutes, or ask the office to reset your PIN.');
    if (!/^\d{4}$/.test(dto.currentPin || '') || !bcrypt.compareSync(dto.currentPin, g.pinHash)) {
      const fails = g.pinFailed + 1;
      await this.db
        .update(staff)
        .set({ pinFailed: fails >= MAX_PIN_FAILS ? 0 : fails, pinLockedUntil: fails >= MAX_PIN_FAILS ? new Date(Date.now() + LOCK_MIN * 60_000) : null })
        .where(eq(staff.id, g.id));
      throw new UnauthorizedException(fails >= MAX_PIN_FAILS ? `Too many wrong PINs. Locked for ${LOCK_MIN} minutes.` : 'Your current PIN is wrong.');
    }
    const pin = dto.newPin || '';
    if (!/^\d{4}$/.test(pin)) throw new BadRequestException('The new PIN must be 4 digits.');
    if (pin === dto.currentPin) throw new BadRequestException('The new PIN must be different from the current one.');
    if (WEAK_PINS.has(pin) || /^(\d)\1{3}$/.test(pin)) throw new BadRequestException('That PIN is too easy to guess. Choose another.');
    await this.db.update(staff).set({ pinHash: bcrypt.hashSync(pin, 10), pinFailed: 0, pinLockedUntil: null, updatedAt: new Date() }).where(eq(staff.id, g.id));
    await this.audit(this.societyId, userId, 'GUARD_PIN_CHANGED', g.id);
    return { changed: true };
  }

  // ---------------------------------------------------------------- office: devices

  async listDevices(userId: string) {
    await this.assertManager(userId);
    const rows = await this.db.select().from(gateDevices).where(and(eq(gateDevices.societyId, this.societyId), isNull(gateDevices.revokedAt)));
    return rows.map((d) => ({
      id: d.id,
      name: d.name,
      paired: !!d.pairedAt,
      pairedAt: d.pairedAt,
      lastSeenAt: d.lastSeenAt,
      pairingPending: !d.pairedAt && !!d.pairingExpiresAt && d.pairingExpiresAt > new Date(),
    }));
  }

  /** Starts pairing a device: an 8-character code valid for 15 minutes, entered once on the device. */
  async createDevice(name: string, userId: string) {
    await this.assertManager(userId);
    if (!name?.trim()) throw new BadRequestException('Give the device a name, like "Main gate tablet".');
    const code = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
    const expires = new Date(Date.now() + 15 * 60_000);
    const [d] = await this.db
      .insert(gateDevices)
      .values({ societyId: this.societyId, name: name.trim().slice(0, 100), pairingCodeHash: sha(code), pairingExpiresAt: expires, createdBy: userId })
      .returning();
    await this.audit(this.societyId, userId, 'GATE_DEVICE_CREATE', d.id, { name: d.name });
    return { id: d.id, name: d.name, code: `${code.slice(0, 4)}-${code.slice(4)}`, expiresAt: expires };
  }

  async revokeDevice(deviceId: string, userId: string) {
    await this.assertManager(userId);
    const [d] = await this.db
      .update(gateDevices)
      .set({ revokedAt: new Date(), tokenHash: null, pairingCodeHash: null })
      .where(and(eq(gateDevices.id, deviceId), eq(gateDevices.societyId, this.societyId)))
      .returning({ id: gateDevices.id });
    if (!d) throw new NotFoundException('Device not found.');
    await this.audit(this.societyId, userId, 'GATE_DEVICE_REVOKE', deviceId);
    return this.listDevices(userId);
  }

  // ---------------------------------------------------------------- the device itself (no sign-in yet)

  /** Exchanges the pairing code for a long-lived device token (stored on the device; only its hash is kept here). */
  async pair(code: string) {
    const c = normalise(code);
    if (c.length !== 8) throw new BadRequestException('Enter the 8-character pairing code from the society portal.');
    const [d] = await this.db.select().from(gateDevices).where(eq(gateDevices.pairingCodeHash, sha(c)));
    if (!d || d.revokedAt || d.pairedAt || !d.pairingExpiresAt || d.pairingExpiresAt < new Date()) {
      throw new BadRequestException('This pairing code is not valid any more. Make a new one in the portal.');
    }
    const token = randomBytes(32).toString('hex');
    const [taken] = await this.db
      .update(gateDevices)
      .set({ tokenHash: sha(token), pairingCodeHash: null, pairingExpiresAt: null, pairedAt: new Date(), lastSeenAt: new Date() })
      .where(and(eq(gateDevices.id, d.id), isNull(gateDevices.pairedAt)))
      .returning({ id: gateDevices.id });
    if (!taken) throw new BadRequestException('This pairing code has already been used.');
    const [s] = await this.db.select({ name: societies.name }).from(societies).where(eq(societies.id, d.societyId));
    await this.audit(d.societyId, null, 'GATE_DEVICE_PAIRED', d.id);
    return { deviceToken: token, deviceName: d.name, societyId: d.societyId, societyName: s?.name || '' };
  }

  private async device(token: string) {
    if (!token || token.length < 32) throw new UnauthorizedException('This device is not paired.');
    const [d] = await this.db.select().from(gateDevices).where(eq(gateDevices.tokenHash, sha(token)));
    if (!d || d.revokedAt) throw new UnauthorizedException('This device was removed by the society office. Pair it again.');
    await this.db.update(gateDevices).set({ lastSeenAt: new Date() }).where(eq(gateDevices.id, d.id));
    return d;
  }

  /** The guards a paired device can sign in (names and duty only). */
  async deviceGuards(token: string) {
    const d = await this.device(token);
    const rows = await this.db
      .select()
      .from(staff)
      .where(and(eq(staff.societyId, d.societyId), inArray(staff.role, GUARD_STAFF_ROLES)))
      .orderBy(staff.name);
    const [s] = await this.db.select({ name: societies.name }).from(societies).where(eq(societies.id, d.societyId));
    return {
      deviceName: d.name,
      societyName: s?.name || '',
      guards: rows
        .filter((g) => !!g.pinHash)
        .map((g) => ({ id: g.id, name: g.name, shiftLabel: shiftLabel(g.shiftStart, g.shiftEnd, g.shiftDays), onDuty: !!currentShift(g.shiftStart, g.shiftEnd, g.shiftDays) })),
    };
  }

  /** PIN sign-in on a paired device, only during the guard's duty time. The session lasts until the shift ends. */
  async deviceSignIn(dto: { deviceToken: string; staffId: string; pin: string }) {
    const d = await this.device(dto.deviceToken);
    const g = await this.guard(dto.staffId, d.societyId);
    if (!g.pinHash) throw new ForbiddenException('No PIN set for you yet. Ask the society office.');
    if (g.pinLockedUntil && g.pinLockedUntil > new Date()) throw new ForbiddenException('Too many wrong PINs. Try again in a few minutes, or ask the office to reset your PIN.');
    if (!/^\d{4}$/.test(dto.pin || '') || !bcrypt.compareSync(dto.pin, g.pinHash)) {
      const fails = g.pinFailed + 1;
      await this.db
        .update(staff)
        .set({ pinFailed: fails >= MAX_PIN_FAILS ? 0 : fails, pinLockedUntil: fails >= MAX_PIN_FAILS ? new Date(Date.now() + LOCK_MIN * 60_000) : null })
        .where(eq(staff.id, g.id));
      throw new UnauthorizedException(fails >= MAX_PIN_FAILS ? `Too many wrong PINs. Locked for ${LOCK_MIN} minutes.` : 'Wrong PIN.');
    }
    const shift = currentShift(g.shiftStart, g.shiftEnd, g.shiftDays);
    if (!shift) {
      throw new ForbiddenException(
        validTime(g.shiftStart) ? `You are not on duty now (${shiftLabel(g.shiftStart, g.shiftEnd, g.shiftDays)}).` : 'No duty time is set for you. Ask the society office.',
      );
    }
    await this.db.update(staff).set({ pinFailed: 0, pinLockedUntil: null }).where(eq(staff.id, g.id));
    const user = await this.ensureAccount(g, d.societyId);
    const expiresIn = Math.max(600, Math.round((shift.end.getTime() + GRACE_MIN * 60_000 - Date.now()) / 1000));
    await this.audit(d.societyId, user.id, 'GUARD_DEVICE_SIGN_IN', g.id, { device: d.name });
    const session = await this.auth.sessionFor(user, { expiresInSeconds: expiresIn, kind: 'guard' });
    return { ...session, guard: { staffId: g.id, name: g.name, shiftEndsAt: shift.end, deviceName: d.name } };
  }

  /** The account a guard acts as: linked on first sign-in, with the SECURITY_SUPERVISOR role in the society. */
  private async ensureAccount(g: typeof staff.$inferSelect, societyId: string) {
    let user = g.userId ? (await this.db.select().from(users).where(eq(users.id, g.userId)))[0] : undefined;
    if (!user) {
      const email = `guard-${g.id}@gate.housive.local`;
      [user] = await this.db
        .insert(users)
        .values({ id: randomUUID(), email, name: g.name, mobile: g.mobile, isActive: true })
        .onConflictDoUpdate({ target: users.email, set: { name: g.name, isActive: true } })
        .returning();
      await this.db.update(staff).set({ userId: user.id }).where(eq(staff.id, g.id));
    }
    const [role] = await this.db.select({ id: roles.id }).from(roles).where(eq(roles.name, 'SECURITY_SUPERVISOR'));
    if (!role) throw new BadRequestException('The security role is missing. Restart the server to create default roles.');
    const [member] = await this.db
      .select({ id: userSocieties.id })
      .from(userSocieties)
      .where(and(eq(userSocieties.userId, user.id), eq(userSocieties.societyId, societyId)));
    if (!member) await this.db.insert(userSocieties).values({ userId: user.id, societyId, roleId: role.id } as any);
    return user;
  }
}
