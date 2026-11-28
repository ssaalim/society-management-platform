'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Check, Loader2, Megaphone, Plus, RefreshCw, Siren, X } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';

interface Alert {
  id: string;
  kind: 'ALERT' | 'DISPUTE' | 'SOS';
  severity: string;
  title: string;
  details: string | null;
  location: string | null;
  flatLabel: string | null;
  peopleInvolved: string | null;
  notifyResidents: boolean;
  status: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
  raisedByName: string | null;
  acknowledgedByName: string | null;
  resolvedByName: string | null;
  resolutionNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
}
interface Notice {
  id: string;
  kind: string;
  kindLabel: string;
  title: string;
  details: string | null;
  location: string | null;
  startsAt: string;
  endsAt: string | null;
  sudden: boolean;
  createdByName: string | null;
}

const errText = (err: any, fallback: string) => {
  const d = err?.response?.data;
  if (Array.isArray(d?.errors) && d.errors.length) return d.errors.map((e: any) => e.message).join(' ');
  return (Array.isArray(d?.message) ? d.message.join(' ') : d?.message) || fallback;
};
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const KIND_BADGE: Record<Alert['kind'], { label: string; variant: 'destructive' | 'warning' | 'info' }> = {
  SOS: { label: 'SOS', variant: 'destructive' },
  ALERT: { label: 'Alert', variant: 'warning' },
  DISPUTE: { label: 'Dispute', variant: 'info' },
};
const NOTICE_KINDS = [
  ['GOVT_VISIT', 'Government department visit'],
  ['HOSPITAL_DRIVE', 'Hospital drive'],
  ['MEDICAL_CAMP', 'Medical camp'],
  ['BLOOD_DRIVE', 'Blood donation drive'],
  ['OTHER', 'Other'],
];

/** The office's view of what security raised: alerts, disputes and SOS, and visit/drive notices. */
export function SecurityDesk() {
  const [tab, setTab] = useState('alerts');
  return (
    <div className="space-y-3.5">
      <div className="flex flex-col gap-2.5 border-b border-slate-200 pb-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <Siren className="h-6 w-6 text-indigo-500 dark:text-indigo-400" />
          <div>
            <h1 className="text-xl font-normal text-slate-900 dark:text-slate-100">Security desk</h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Alerts, disputes and SOS raised by security, and notices about visits and drives.</p>
          </div>
        </div>
      </div>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="alerts">Alerts</TabsTrigger>
          <TabsTrigger value="notices">Visits & drives</TabsTrigger>
          <TabsTrigger value="parcels">Parcels</TabsTrigger>
          <TabsTrigger value="logbook">Log book</TabsTrigger>
        </TabsList>
        <TabsContent value="alerts">{tab === 'alerts' && <AlertsPanel />}</TabsContent>
        <TabsContent value="notices">{tab === 'notices' && <NoticesPanel />}</TabsContent>
        <TabsContent value="parcels">{tab === 'parcels' && <ParcelsPanel />}</TabsContent>
        <TabsContent value="logbook">{tab === 'logbook' && <LogbookPanel />}</TabsContent>
      </Tabs>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ alerts

function AlertsPanel() {
  const [scope, setScope] = useState<'open' | 'all'>('open');
  const [list, setList] = useState<Alert[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [closing, setClosing] = useState<Alert | null>(null);
  const [raising, setRaising] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiClient.get('/security/alerts', { params: { scope } });
      setList(res.data.data);
      setError(null);
    } catch (err) {
      setError(errText(err, 'Could not load alerts.'));
      setList([]);
    }
  }, [scope]);
  useEffect(() => {
    load();
    // Light polling while the page is open, so a new SOS shows up without a reload.
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [load]);

  const act = async (id: string, fn: () => Promise<unknown>) => {
    setBusy(id);
    try {
      await fn();
      await load();
    } catch (err) {
      setError(errText(err, 'That did not work.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <NativeSelect aria-label="Show" className="w-auto" value={scope} onChange={(e) => setScope(e.target.value as 'open' | 'all')}>
          <option value="open">Open</option>
          <option value="all">Last 90 days</option>
        </NativeSelect>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={load} aria-label="Refresh">
            <RefreshCw />
          </Button>
          <Button size="sm" onClick={() => setRaising(true)}>
            <Plus /> Raise alert
          </Button>
        </div>
      </div>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {!list ? (
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      ) : list.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">{scope === 'open' ? 'Nothing open. All quiet.' : 'No alerts in the last 90 days.'}</CardContent>
        </Card>
      ) : (
        list.map((a) => (
          <Card key={a.id} className={a.kind === 'SOS' && a.status !== 'RESOLVED' ? 'border-red-300 dark:border-red-800' : ''}>
            <CardContent className="space-y-1.5 p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant={KIND_BADGE[a.kind].variant}>{KIND_BADGE[a.kind].label}</Badge>
                {a.kind === 'ALERT' && <Badge variant="outline">{a.severity.toLowerCase()}</Badge>}
                <Badge variant={a.status === 'RESOLVED' ? 'success' : a.status === 'OPEN' ? 'destructive' : 'warning'}>
                  {a.status === 'OPEN' ? 'Open' : a.status === 'ACKNOWLEDGED' ? 'Being handled' : 'Closed'}
                </Badge>
                <span className="text-muted-foreground">{when(a.createdAt)}</span>
                {a.notifyResidents && <span className="text-muted-foreground">· residents told</span>}
              </div>
              <div className="font-medium">{a.title}</div>
              {(a.flatLabel || a.location) && <div className="text-sm text-muted-foreground">{[a.flatLabel ? `Flat ${a.flatLabel}` : null, a.location].filter(Boolean).join(' · ')}</div>}
              {a.peopleInvolved && <div className="text-sm text-muted-foreground">People: {a.peopleInvolved}</div>}
              {a.details && <div className="whitespace-pre-line text-sm">{a.details}</div>}
              <div className="text-xs text-muted-foreground">
                Raised by {a.raisedByName || 'someone'}
                {a.acknowledgedByName ? ` · taken up by ${a.acknowledgedByName}` : ''}
                {a.resolvedByName ? ` · closed by ${a.resolvedByName}` : ''}
              </div>
              {a.resolutionNote && <div className="rounded-md bg-muted/50 p-2 text-sm">Resolution: {a.resolutionNote}</div>}
              {a.status !== 'RESOLVED' && (
                <div className="flex gap-2 pt-1">
                  {a.status === 'OPEN' && (
                    <Button size="sm" disabled={busy === a.id} onClick={() => act(a.id, () => apiClient.post(`/security/alerts/${a.id}/acknowledge`))}>
                      {busy === a.id ? <Loader2 className="animate-spin" /> : <Check />} I&apos;m on it
                    </Button>
                  )}
                  <Button size="sm" variant="outline" disabled={busy === a.id} onClick={() => setClosing(a)}>
                    Close
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        ))
      )}
      {closing && (
        <CloseDialog
          alert={closing}
          onClose={() => setClosing(null)}
          onSave={(note) => {
            const a = closing;
            setClosing(null);
            act(a.id, () => apiClient.post(`/security/alerts/${a.id}/resolve`, { note }));
          }}
        />
      )}
      {raising && <RaiseDialog onClose={() => setRaising(false)} onDone={() => (setRaising(false), load())} />}
    </div>
  );
}

function CloseDialog({ alert, onClose, onSave }: { alert: Alert; onClose: () => void; onSave: (note: string | null) => void }) {
  const [note, setNote] = useState('');
  return (
    <Dialog open onOpenChange={(o: boolean) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Close “{alert.title}”</DialogTitle>
          <DialogDescription>Whoever raised it is told it is closed, with your note.</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="cl-note">How was it resolved? (optional)</Label>
          <Textarea id="cl-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Plumber fixed the valve" />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => onSave(note.trim() || null)}>Close alert</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RaiseDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [d, setD] = useState({ kind: 'ALERT', severity: 'MEDIUM', title: '', location: '', details: '', peopleInvolved: '', notifyResidents: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await apiClient.post('/security/alerts', {
        ...d,
        title: d.title.trim(),
        location: d.location.trim() || null,
        details: d.details.trim() || null,
        peopleInvolved: d.peopleInvolved.trim() || null,
      });
      onDone();
    } catch (err) {
      setError(errText(err, 'Could not raise the alert.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o: boolean) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Raise an alert</DialogTitle>
          <DialogDescription>The office, committee and security are told straight away.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="ra-kind">Type</Label>
            <NativeSelect id="ra-kind" value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value })}>
              <option value="ALERT">Alert</option>
              <option value="DISPUTE">Dispute</option>
              <option value="SOS">SOS (emergency)</option>
            </NativeSelect>
          </div>
          {d.kind === 'ALERT' && (
            <div className="space-y-1.5">
              <Label htmlFor="ra-sev">How serious</Label>
              <NativeSelect id="ra-sev" value={d.severity} onChange={(e) => setD({ ...d, severity: e.target.value })}>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="CRITICAL">Critical</option>
              </NativeSelect>
            </div>
          )}
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ra-title">What is happening</Label>
            <Input id="ra-title" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ra-loc">Where (optional)</Label>
            <Input id="ra-loc" value={d.location} onChange={(e) => setD({ ...d, location: e.target.value })} placeholder="e.g. Basement 1, B wing lobby" />
          </div>
          {d.kind === 'DISPUTE' && (
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="ra-people">People involved</Label>
              <Input id="ra-people" value={d.peopleInvolved} onChange={(e) => setD({ ...d, peopleInvolved: e.target.value })} />
            </div>
          )}
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ra-details">Details (optional)</Label>
            <Textarea id="ra-details" rows={3} value={d.details} onChange={(e) => setD({ ...d, details: e.target.value })} />
          </div>
          {d.kind !== 'DISPUTE' && (
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" checked={d.notifyResidents} onChange={(e) => setD({ ...d, notifyResidents: e.target.checked })} />
              Also tell every resident (fire, gas leak, evacuation)
            </label>
          )}
        </div>
        {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={d.kind === 'SOS' ? 'destructive' : 'default'} disabled={busy || !d.title.trim()} onClick={save}>
            {busy ? <Loader2 className="animate-spin" /> : <AlertTriangle />} {d.kind === 'SOS' ? 'Send SOS' : 'Send'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------------------------------------------------------ notices

function NoticesPanel() {
  const [list, setList] = useState<Notice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const load = useCallback(async () => {
    try {
      const res = await apiClient.get('/security/notices');
      setList(res.data.data);
      setError(null);
    } catch (err) {
      setError(errText(err, 'Could not load notices.'));
      setList([]);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const cancel = async (n: Notice) => {
    if (!window.confirm(`Cancel “${n.title}”? Every resident is told.`)) return;
    try {
      await apiClient.post(`/security/notices/${n.id}/cancel`);
      await load();
    } catch (err) {
      setError(errText(err, 'Could not cancel.'));
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button size="sm" onClick={() => setCreating(true)}>
          <Megaphone /> New notice
        </Button>
      </div>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {!list ? (
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      ) : list.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">No upcoming visits or drives.</CardContent>
        </Card>
      ) : (
        list.map((n) => (
          <Card key={n.id}>
            <CardContent className="flex flex-wrap items-start justify-between gap-3 p-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge variant="info">{n.kindLabel}</Badge>
                  {n.sudden && <Badge variant="warning">Sudden</Badge>}
                </div>
                <div className="font-medium">{n.title}</div>
                <div className="text-sm text-muted-foreground">
                  {when(n.startsAt)}
                  {n.endsAt ? ` – ${when(n.endsAt)}` : ''}
                  {n.location ? ` · ${n.location}` : ''}
                </div>
                {n.details && <div className="whitespace-pre-line text-sm">{n.details}</div>}
                {n.createdByName && <div className="text-xs text-muted-foreground">By {n.createdByName}</div>}
              </div>
              <Button size="sm" variant="ghost" className="text-red-600" onClick={() => cancel(n)}>
                <X /> Cancel
              </Button>
            </CardContent>
          </Card>
        ))
      )}
      {creating && <NoticeDialog onClose={() => setCreating(false)} onDone={() => (setCreating(false), load())} />}
    </div>
  );
}

function NoticeDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const [d, setD] = useState({ kind: 'GOVT_VISIT', title: '', location: '', details: '', date: today, start: '10:00', end: '13:00', sudden: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const startsAt = new Date(`${d.date}T${d.start}:00+05:30`);
      let endsAt = d.end ? new Date(`${d.date}T${d.end}:00+05:30`) : null;
      if (endsAt && endsAt <= startsAt) endsAt = new Date(endsAt.getTime() + 86400_000);
      await apiClient.post('/security/notices', {
        kind: d.kind,
        title: d.title.trim(),
        location: d.location.trim() || null,
        details: d.details.trim() || null,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt ? endsAt.toISOString() : null,
        sudden: d.sudden,
      });
      onDone();
    } catch (err) {
      setError(errText(err, 'Could not send the notice.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o: boolean) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New visit / drive notice</DialogTitle>
          <DialogDescription>Every resident is told, and it shows in the resident app.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5 sm:col-span-3">
            <Label htmlFor="nt-kind">Type</Label>
            <NativeSelect id="nt-kind" value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value })}>
              {NOTICE_KINDS.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5 sm:col-span-3">
            <Label htmlFor="nt-title">Title</Label>
            <Input id="nt-title" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} placeholder="e.g. BMC water inspection team" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nt-date">Date</Label>
            <Input id="nt-date" type="date" value={d.date} onChange={(e) => setD({ ...d, date: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nt-start">From</Label>
            <Input id="nt-start" type="time" value={d.start} onChange={(e) => setD({ ...d, start: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nt-end">To</Label>
            <Input id="nt-end" type="time" value={d.end} onChange={(e) => setD({ ...d, end: e.target.value })} />
          </div>
          <div className="space-y-1.5 sm:col-span-3">
            <Label htmlFor="nt-loc">Where (optional)</Label>
            <Input id="nt-loc" value={d.location} onChange={(e) => setD({ ...d, location: e.target.value })} placeholder="e.g. Clubhouse" />
          </div>
          <div className="space-y-1.5 sm:col-span-3">
            <Label htmlFor="nt-details">Details (optional)</Label>
            <Textarea id="nt-details" rows={3} value={d.details} onChange={(e) => setD({ ...d, details: e.target.value })} />
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-3">
            <input type="checkbox" checked={d.sudden} onChange={(e) => setD({ ...d, sudden: e.target.checked })} />
            Sudden (unplanned) visit
          </label>
        </div>
        {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || !d.title.trim()} onClick={save}>
            {busy ? <Loader2 className="animate-spin" /> : <Megaphone />} Send to residents
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------------------------------------------------------ parcels

interface Parcel {
  id: string;
  flatLabel: string;
  carrier: string | null;
  description: string | null;
  recipientName: string | null;
  status: 'AT_GATE' | 'COLLECTED' | 'RETURNED';
  receivedAt: string;
  receivedByName: string | null;
  collectedByName: string | null;
  note: string | null;
}

function ParcelsPanel() {
  const [scope, setScope] = useState<'gate' | 'recent'>('gate');
  const [list, setList] = useState<Parcel[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setList(null);
    apiClient
      .get('/security/parcels', { params: { scope } })
      .then((res) => setList(res.data.data))
      .catch((err) => {
        setError(errText(err, 'Could not load parcels.'));
        setList([]);
      });
  }, [scope]);
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <NativeSelect aria-label="Show" className="w-auto" value={scope} onChange={(e) => setScope(e.target.value as 'gate' | 'recent')}>
          <option value="gate">Waiting at the gate</option>
          <option value="recent">Last 30 days</option>
        </NativeSelect>
        <span className="text-xs text-muted-foreground">Guards log and hand over parcels in the Housive Security app.</span>
      </div>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {!list ? (
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      ) : list.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">{scope === 'gate' ? 'No parcels waiting at the gate.' : 'No parcels in the last 30 days.'}</CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="divide-y p-0">
            {list.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <span>
                  <span className="font-medium">Flat {p.flatLabel}</span> · {p.carrier || 'Parcel'}
                  {p.description ? ` – ${p.description}` : ''}
                  {p.recipientName ? ` · for ${p.recipientName}` : ''}
                  <span className="block text-xs text-muted-foreground">
                    Received {when(p.receivedAt)}
                    {p.receivedByName ? ` by ${p.receivedByName}` : ''}
                    {p.collectedByName ? ` · collected by ${p.collectedByName}` : ''}
                    {p.note ? ` · ${p.note}` : ''}
                  </span>
                </span>
                <Badge variant={p.status === 'AT_GATE' ? 'warning' : p.status === 'COLLECTED' ? 'success' : 'muted'}>
                  {p.status === 'AT_GATE' ? 'At gate' : p.status === 'COLLECTED' ? 'Collected' : 'Returned'}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ log book

interface LogEntry {
  id: string;
  kind: 'HANDOVER' | 'NOTE';
  text: string;
  authorName: string | null;
  createdAt: string;
}

function LogbookPanel() {
  const [days, setDays] = useState('7');
  const [list, setList] = useState<LogEntry[] | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const res = await apiClient.get('/security/logbook', { params: { days } });
      setList(res.data.data);
    } catch (err) {
      setError(errText(err, 'Could not load the log book.'));
      setList([]);
    }
  }, [days]);
  useEffect(() => {
    load();
  }, [load]);
  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      await apiClient.post('/security/logbook', { kind: 'NOTE', text: text.trim() });
      setText('');
      await load();
    } catch (err) {
      setError(errText(err, 'Could not add the note.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3">
      <Card>
        <CardContent className="flex flex-wrap items-end gap-2 p-4">
          <div className="min-w-[240px] flex-1 space-y-1.5">
            <Label htmlFor="lb-text">Add a note for security</Label>
            <Input id="lb-text" value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Water tanker arriving at 7 am tomorrow, let it in" />
          </div>
          <Button disabled={busy || !text.trim()} onClick={add}>
            {busy ? <Loader2 className="animate-spin" /> : <Plus />} Add
          </Button>
          <NativeSelect aria-label="Period" className="w-auto" value={days} onChange={(e) => setDays(e.target.value)}>
            <option value="2">Last 2 days</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
          </NativeSelect>
        </CardContent>
      </Card>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {!list ? (
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      ) : list.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">Nothing written in this period.</CardContent>
        </Card>
      ) : (
        list.map((l) => (
          <Card key={l.id}>
            <CardContent className="space-y-1 p-4">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Badge variant={l.kind === 'HANDOVER' ? 'info' : 'muted'}>{l.kind === 'HANDOVER' ? 'Shift handover' : 'Note'}</Badge>
                {when(l.createdAt)}
                {l.authorName ? ` · ${l.authorName}` : ''}
              </div>
              <div className="whitespace-pre-line text-sm">{l.text}</div>
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}
