import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Modal, Platform, Pressable, Vibration, View } from 'react-native';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { Avatar, Button, Ionicons, T } from '@/components/ui';
import { Visit, decide } from '@/components/visitors';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { PopupKind, WALK_IN_ALLOW, WALK_IN_DENY } from '@/lib/push';
import { isGuardOnly } from '@/lib/roles';
import { C } from '@/lib/theme';

interface Popup {
  kind: PopupKind;
  id: string | null;
  title: string;
  body: string;
}

/** How often the app looks for visitors waiting at the gate while it is open (also covers phones without push). */
const POLL_MS = 20_000;
const RING = [0, 600, 400, 600, 400, 600];

/**
 * Full-screen pop-ups for what needs attention now:
 * - a visitor at the gate for my flat: Allow / Deny, with vibration;
 * - SOS: red alert with vibration until dismissed;
 * - a parcel at the gate: pop-up with its pickup code;
 * - a visit or drive notice: quiet pop-up.
 * They come from push notifications (received while open, or tapped, including the Allow / Deny buttons on the
 * notification). Waiting walk-ins are also checked every 20 seconds while the app is open, so an approval never
 * depends on push alone.
 */
export function GatePopups() {
  const { society, memberships, switchSociety } = useAuth();
  const [queue, setQueue] = useState<Popup[]>([]);
  const seen = useRef(new Set<string>());
  const resident = !!society && !isGuardOnly(society.role);

  const show = useCallback((p: Popup) => {
    const key = `${p.kind}:${p.id || p.title}`;
    if (seen.current.has(key)) return;
    seen.current.add(key);
    setQueue((q) => [...q, p]);
  }, []);

  /** A notification arrived or was tapped: switch to its society if needed, then pop it up or act on its button. */
  const handle = useCallback(
    async (n: Notifications.Notification, action?: string) => {
      const data = (n.request.content.data || {}) as { popup?: PopupKind; id?: string | null; societyId?: string | null };
      if (!data.popup) return;
      if (data.societyId && data.societyId !== society?.societyId) {
        if (!memberships.some((m) => m.societyId === data.societyId)) return;
        await switchSociety(data.societyId);
      }
      if (data.popup === 'WALK_IN' && data.id && (action === WALK_IN_ALLOW || action === WALK_IN_DENY)) {
        seen.current.add(`WALK_IN:${data.id}`);
        await decide(data.id, action === WALK_IN_ALLOW);
        return;
      }
      show({ kind: data.popup, id: data.id || null, title: n.request.content.title || '', body: n.request.content.body || '' });
    },
    [society?.societyId, memberships, switchSociety, show],
  );

  // Push: received while open, tapped (or a button pressed), and the one that opened the app.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const a = Notifications.addNotificationReceivedListener((n) => handle(n));
    const b = Notifications.addNotificationResponseReceivedListener((r) => {
      if (r.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) Notifications.dismissNotificationAsync(r.notification.request.identifier).catch(() => undefined);
      handle(r.notification, r.actionIdentifier);
    });
    Notifications.getLastNotificationResponseAsync()
      .then((r) => r && handle(r.notification, r.actionIdentifier))
      .catch(() => undefined);
    return () => {
      a.remove();
      b.remove();
    };
  }, [handle]);

  // Walk-ins waiting for my flats, checked while the app is open.
  useEffect(() => {
    if (!resident) return;
    let stop = false;
    const check = async () => {
      if (AppState.currentState !== 'active') return;
      try {
        const res = await api<{ visits: Visit[] }>('/visitors/mine');
        if (stop) return;
        for (const v of res.visits.filter((x) => x.status === 'PENDING' && !x.noResponse)) {
          show({ kind: 'WALK_IN', id: v.id, title: `${v.typeLabel} at the gate`, body: '' });
        }
      } catch {
        /* offline: try again on the next tick */
      }
    };
    check();
    const t = setInterval(check, POLL_MS);
    const sub = AppState.addEventListener('change', (st) => st === 'active' && check());
    return () => {
      stop = true;
      clearInterval(t);
      sub.remove();
    };
  }, [resident, show]);

  const current = queue[0];
  const close = useCallback(() => {
    Vibration.cancel();
    setQueue((q) => q.slice(1));
  }, []);

  // Ring (vibrate) for walk-ins, SOS and parcels; notices stay quiet. SOS keeps buzzing until it is dismissed.
  useEffect(() => {
    if (!current || current.kind === 'NOTICE' || Platform.OS === 'web') return;
    Vibration.vibrate(RING, current.kind === 'SOS');
    return () => Vibration.cancel();
  }, [current]);

  if (!current) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: current.kind === 'SOS' ? 'rgba(127,29,29,0.92)' : 'rgba(20,16,40,0.55)', justifyContent: 'center', padding: 20 }}>
        <View style={{ backgroundColor: '#fff', borderRadius: 22, padding: 22, gap: 14, maxWidth: 460, width: '100%', alignSelf: 'center' }}>
          {current.kind === 'WALK_IN' ? (
            <WalkIn popup={current} onDone={close} />
          ) : (
            <Simple popup={current} onDone={close} />
          )}
        </View>
      </View>
    </Modal>
  );
}

const LOOK: Record<Exclude<PopupKind, 'WALK_IN'>, { icon: React.ComponentProps<typeof Ionicons>['name']; color: string; bg: string; label: string }> = {
  SOS: { icon: 'warning', color: '#B91C1C', bg: '#FEE2E2', label: 'Emergency' },
  PARCEL: { icon: 'cube', color: '#0E7490', bg: '#ECFEFF', label: 'Parcel at the gate' },
  NOTICE: { icon: 'megaphone', color: '#6D28D9', bg: '#F3E8FF', label: 'Notice' },
};

function Simple({ popup, onDone }: { popup: Popup; onDone: () => void }) {
  const look = LOOK[popup.kind as Exclude<PopupKind, 'WALK_IN'>];
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: look.bg, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={look.icon} size={28} color={look.color} />
        </View>
        <T style={{ color: look.color, fontSize: 13 }} weight="medium">
          {look.label}
        </T>
      </View>
      <T weight="semibold" style={{ fontSize: 20 }}>
        {popup.title}
      </T>
      {!!popup.body && <T style={{ color: C.sub, fontSize: 15 }}>{popup.body}</T>}
      <Button label={popup.kind === 'SOS' ? 'I have seen it' : 'OK'} onPress={onDone} />
      {popup.kind === 'PARCEL' && (
        <Pressable onPress={() => (onDone(), router.push('/'))} style={{ alignSelf: 'center' }}>
          <T style={{ color: C.orangeDeep }}>See it on Home</T>
        </Pressable>
      )}
    </>
  );
}

/** A visitor waiting at the gate: details and Allow / Deny. Shows if someone else in the flat already answered. */
function WalkIn({ popup, onDone }: { popup: Popup; onDone: () => void }) {
  const [visit, setVisit] = useState<Visit | null | undefined>(undefined);
  const [busy, setBusy] = useState<'allow' | 'deny' | null>(null);

  useEffect(() => {
    api<{ visits: Visit[] }>('/visitors/mine')
      .then((r) => setVisit(r.visits.find((v) => v.id === popup.id) || null))
      .catch(() => setVisit(null));
  }, [popup.id]);

  const answer = async (allow: boolean) => {
    if (!popup.id) return;
    setBusy(allow ? 'allow' : 'deny');
    const ok = await decide(popup.id, allow);
    setBusy(null);
    if (ok) onDone();
  };

  if (visit === undefined) return <T style={{ color: C.sub, textAlign: 'center', paddingVertical: 20 }}>Loading…</T>;
  const waiting = visit && visit.status === 'PENDING' && !visit.noResponse;
  return (
    <>
      <T style={{ color: C.orangeDeep, fontSize: 13 }} weight="medium">
        Someone at the gate{visit ? ` · ${visit.flatLabel}` : ''}
      </T>
      {visit ? (
        <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
          <Avatar name={visit.name} size={60} />
          <View style={{ flex: 1, gap: 2 }}>
            <T weight="semibold" style={{ fontSize: 20 }}>
              {visit.name}
              {visit.headcount && visit.headcount > 1 ? ` +${visit.headcount - 1}` : ''}
            </T>
            <T style={{ color: C.sub }}>{[visit.typeLabel, visit.company, visit.purpose].filter(Boolean).join(' · ')}</T>
            {visit.vehicleNumber && <T style={{ color: C.sub, fontSize: 13 }}>Vehicle {visit.vehicleNumber}</T>}
          </View>
        </View>
      ) : (
        <T weight="semibold" style={{ fontSize: 18 }}>
          {popup.title}
        </T>
      )}
      {waiting ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button label="Deny" variant="outline" icon="close" style={{ flex: 1 }} busy={busy === 'deny'} disabled={!!busy} onPress={() => answer(false)} />
          <Button label="Allow" icon="checkmark" style={{ flex: 1 }} busy={busy === 'allow'} disabled={!!busy} onPress={() => answer(true)} />
        </View>
      ) : (
        <>
          <T style={{ color: C.sub }}>
            {visit
              ? visit.status === 'DENIED'
                ? `Already denied${visit.decidedByName ? ` by ${visit.decidedByName}` : ''}.`
                : visit.noResponse
                  ? 'The guard has already handled this visitor.'
                  : `Already allowed${visit.decidedByName ? ` by ${visit.decidedByName}` : ''}.`
              : 'This visitor is no longer waiting.'}
          </T>
          <Button label="OK" onPress={onDone} />
        </>
      )}
      {waiting && (
        <Pressable onPress={onDone} style={{ alignSelf: 'center' }}>
          <T style={{ color: C.faint }}>Decide later</T>
        </Pressable>
      )}
    </>
  );
}
