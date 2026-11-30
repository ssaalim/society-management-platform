import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { DRIZZLE_PROVIDER, DrizzleDB } from '@core/database/database.module';
import { pushTokens } from '../../../database/schema';

/**
 * What the app should do with a notification beyond listing it:
 * - WALK_IN: full-screen approve/deny pop-up with tone and vibration (channel "gate");
 * - SOS: full-screen red alert with the urgent tone (channel "urgent");
 * - PARCEL: pop-up with tone (channel "gate");
 * - NOTICE: pop-up without tone (channel "notice": heads-up but silent).
 */
export type PopupKind = 'WALK_IN' | 'SOS' | 'PARCEL' | 'NOTICE';
export interface Popup {
  kind: PopupKind;
  /** The record it is about (visit, alert, parcel or notice id). */
  id?: string;
  societyId?: string;
}

interface Pending {
  userId: string;
  title: string;
  body: string;
  urgent: boolean;
  popup?: Popup;
}

const CHANNEL: Record<PopupKind, string> = { WALK_IN: 'gate', SOS: 'urgent', PARCEL: 'gate', NOTICE: 'notice' };

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const FLUSH_MS = 400;
const CHUNK = 100;

/**
 * Sends every in-app notification to the recipient's phones through Expo's push service. Notifications are queued
 * and sent in batches (one token lookup and one request per 100 messages), so a notice to every resident costs a
 * handful of calls. Tokens Expo reports as gone are switched off. PUSH_NOTIFICATIONS=off disables sending.
 */
@Injectable()
export class PushService implements OnModuleDestroy {
  private readonly logger = new Logger(PushService.name);
  private queue: Pending[] = [];
  private timer: NodeJS.Timeout | null = null;
  private readonly enabled = process.env.PUSH_NOTIFICATIONS !== 'off';

  constructor(@Inject(DRIZZLE_PROVIDER) private readonly db: DrizzleDB) {}

  enqueue(userId: string, title: string, body: string, popup?: Popup) {
    if (!this.enabled || !userId) return;
    const urgent = popup?.kind === 'SOS' || /🚨|\bSOS\b/.test(title);
    this.queue.push({ userId, title: title.slice(0, 120), body: body.slice(0, 300), urgent, popup });
    if (!this.timer) this.timer = setTimeout(() => this.flush().catch((e) => this.logger.warn(`Push failed: ${e?.message}`)), FLUSH_MS);
  }

  async onModuleDestroy() {
    if (this.timer) clearTimeout(this.timer);
    await this.flush().catch(() => undefined);
  }

  private async flush() {
    this.timer = null;
    const batch = this.queue;
    this.queue = [];
    if (!batch.length) return;
    const userIds = [...new Set(batch.map((b) => b.userId))];
    const rows = await this.db
      .select({ userId: pushTokens.userId, token: pushTokens.token })
      .from(pushTokens)
      .where(and(inArray(pushTokens.userId, userIds), isNull(pushTokens.disabledAt)));
    if (!rows.length) return;
    const byUser = new Map<string, string[]>();
    for (const r of rows) byUser.set(r.userId, [...(byUser.get(r.userId) || []), r.token]);

    const messages = batch.flatMap((b) =>
      (byUser.get(b.userId) || []).map((to) => {
        const channelId = b.popup ? CHANNEL[b.popup.kind] : b.urgent ? 'urgent' : 'default';
        return {
          to,
          title: b.title,
          body: b.body,
          // Notices pop up silently; everything else plays the channel's sound.
          sound: b.popup?.kind === 'NOTICE' ? null : 'default',
          priority: b.popup || b.urgent ? 'high' : 'default',
          channelId,
          // Walk-ins carry Allow / Deny buttons on the notification itself.
          ...(b.popup?.kind === 'WALK_IN' ? { categoryId: 'walk_in' } : {}),
          data: { urgent: b.urgent, ...(b.popup ? { popup: b.popup.kind, id: b.popup.id || null, societyId: b.popup.societyId || null } : {}) },
        };
      }),
    );
    for (let i = 0; i < messages.length; i += CHUNK) {
      const chunk = messages.slice(i, i + CHUNK);
      const res = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(process.env.EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` } : {}),
        },
        body: JSON.stringify(chunk),
      });
      const json: any = await res.json().catch(() => ({}));
      if (!res.ok) {
        this.logger.warn(`Expo push rejected ${chunk.length} messages (${res.status}).`);
        continue;
      }
      // Tickets come back in the same order; switch off tokens for apps that were uninstalled.
      const gone: string[] = [];
      (json?.data || []).forEach((t: any, idx: number) => {
        if (t?.status === 'error' && t?.details?.error === 'DeviceNotRegistered') gone.push(chunk[idx].to);
      });
      if (gone.length) await this.db.update(pushTokens).set({ disabledAt: new Date() }).where(inArray(pushTokens.token, gone));
    }
  }

  /** Remembers this phone for the signed-in user (moving the token if someone else used the phone before). */
  async register(userId: string, dto: { token: string; platform?: string; app?: string }) {
    const token = String(dto?.token || '');
    if (!/^(ExponentPushToken|ExpoPushToken)\[[^\]]{10,}\]$/.test(token)) return { registered: false };
    await this.db
      .insert(pushTokens)
      .values({ userId, token, platform: dto.platform?.slice(0, 20) || null, app: dto.app?.slice(0, 20) || null })
      .onConflictDoUpdate({ target: pushTokens.token, set: { userId, platform: dto.platform?.slice(0, 20) || null, app: dto.app?.slice(0, 20) || null, lastSeenAt: new Date(), disabledAt: null } });
    return { registered: true };
  }

  /** Signing out: this phone stops getting that user's notifications. */
  async unregister(userId: string, token: string) {
    await this.db.update(pushTokens).set({ disabledAt: new Date() }).where(and(eq(pushTokens.userId, userId), eq(pushTokens.token, String(token || ''))));
    return { registered: false };
  }
}
