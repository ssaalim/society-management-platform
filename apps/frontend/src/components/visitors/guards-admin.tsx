'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, Loader2, Plus, Smartphone, Trash2 } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Notice, errText, fmtDateTime } from './visitor-utils';

interface Guard {
  id: string;
  name: string;
  mobile: string;
  role: string;
  shiftStart: string | null;
  shiftEnd: string | null;
  shiftDays: string | null;
  shiftLabel: string;
  onDuty: boolean;
  hasPin: boolean;
  locked: boolean;
}
interface Device {
  id: string;
  name: string;
  paired: boolean;
  pairedAt: string | null;
  lastSeenAt: string | null;
  pairingPending: boolean;
}

const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

/** Office: guards' duty times and PINs, and the phones/tablets paired for the gate (Housive Security app). */
export function GuardsAdmin() {
  const [guards, setGuards] = useState<Guard[] | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [editing, setEditing] = useState<Guard | null>(null);
  const [shownPin, setShownPin] = useState<{ name: string; pin: string } | null>(null);
  const [pairing, setPairing] = useState<{ name: string; code: string; expiresAt: string } | null>(null);
  const [newDevice, setNewDevice] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [g, d] = await Promise.all([apiClient.get('/guards'), apiClient.get('/guards/devices')]);
      setGuards(g.data.data);
      setDevices(d.data.data);
    } catch (err) {
      setNotice({ type: 'error', text: errText(err, 'Could not load guards.') });
      setGuards([]);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setNotice(null);
    try {
      await fn();
    } catch (err) {
      setNotice({ type: 'error', text: errText(err, 'That did not work.') });
    } finally {
      setBusy(false);
    }
  };

  if (!guards) return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />;
  return (
    <div className="space-y-4">
      <Notice notice={notice} />
      <Card>
        <CardHeader className="block space-y-1.5">
          <CardTitle className="text-base">Security guards</CardTitle>
          <CardDescription>
            Guards are the staff with a security role (add them under Complaints → Staff & Technicians). Set each guard&apos;s duty time and give them a PIN; they can sign in on a
            paired gate device only while on duty (30 minutes either side), and stay signed in until the shift ends.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {guards.length === 0 ? (
            <p className="p-6 pt-0 text-sm text-muted-foreground">No security staff yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Guard</TableHead>
                    <TableHead>Duty time (IST)</TableHead>
                    <TableHead>PIN</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {guards.map((g) => (
                    <TableRow key={g.id}>
                      <TableCell>
                        <div className="font-medium">{g.name.replace(/\s*\(.*\)$/, '')}</div>
                        <div className="text-xs text-muted-foreground">
                          {g.mobile} · {g.role.replace(/_/g, ' ').toLowerCase()}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm">
                        {g.shiftLabel} {g.onDuty && <Badge variant="success" className="ml-1">On duty</Badge>}
                      </TableCell>
                      <TableCell>
                        {g.locked ? <Badge variant="destructive">Locked</Badge> : g.hasPin ? <Badge variant="success">Set</Badge> : <Badge variant="muted">Not set</Badge>}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right">
                        <Button size="sm" variant="outline" className="mr-1 h-7" onClick={() => setEditing(g)}>
                          Duty time
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7"
                          disabled={busy}
                          onClick={() =>
                            (!g.hasPin || window.confirm(`Make a new PIN for ${g.name}? The old one stops working.`)) &&
                            act(async () => {
                              const res = await apiClient.post(`/guards/${g.id}/pin`);
                              setShownPin(res.data.data);
                              await load();
                            })
                          }
                        >
                          <KeyRound /> {g.hasPin ? 'New PIN' : 'Make PIN'}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <div>
            <CardTitle className="text-base">Gate devices</CardTitle>
            <CardDescription>Phones or tablets at the gate running the Housive Security app. Pair each one once; remove it if it is lost.</CardDescription>
          </div>
          <Button size="sm" onClick={() => setNewDevice(true)}>
            <Plus /> Pair a device
          </Button>
        </CardHeader>
        <CardContent className="space-y-1.5">
          {devices.length === 0 ? (
            <p className="text-sm text-muted-foreground">No devices paired.</p>
          ) : (
            devices.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
                <span className="flex items-center gap-2">
                  <Smartphone className="h-4 w-4 text-indigo-500" />
                  <span className="font-medium">{d.name}</span>
                  {d.paired ? <Badge variant="success">Paired</Badge> : d.pairingPending ? <Badge variant="warning">Waiting for code</Badge> : <Badge variant="muted">Code expired</Badge>}
                </span>
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                  {d.lastSeenAt ? `Last used ${fmtDateTime(d.lastSeenAt)}` : ''}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-red-600"
                    disabled={busy}
                    aria-label={`Remove ${d.name}`}
                    onClick={() =>
                      window.confirm(`Remove ${d.name}? Guards can no longer sign in on it.`) &&
                      act(async () => {
                        const res = await apiClient.delete(`/guards/devices/${d.id}`);
                        setDevices(res.data.data);
                      })
                    }
                  >
                    <Trash2 />
                  </Button>
                </span>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {editing && (
        <ShiftDialog
          guard={editing}
          onClose={() => setEditing(null)}
          onSave={(body) =>
            act(async () => {
              const res = await apiClient.patch(`/guards/${editing.id}/shift`, body);
              setGuards(res.data.data);
              setEditing(null);
              setNotice({ type: 'success', text: 'Duty time saved.' });
            })
          }
        />
      )}
      {newDevice && (
        <NewDeviceDialog
          onClose={() => setNewDevice(false)}
          onSave={(name) =>
            act(async () => {
              const res = await apiClient.post('/guards/devices', { name });
              setNewDevice(false);
              setPairing(res.data.data);
              await load();
            })
          }
        />
      )}
      {shownPin && (
        <Dialog open onOpenChange={(o: boolean) => !o && setShownPin(null)}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>PIN for {shownPin.name.replace(/\s*\(.*\)$/, '')}</DialogTitle>
              <DialogDescription>Tell the guard this PIN in person. It is shown only now; make a new one if it is forgotten.</DialogDescription>
            </DialogHeader>
            <div className="rounded-md border bg-muted/40 py-4 text-center font-mono text-4xl font-semibold tracking-[0.5em]">{shownPin.pin}</div>
            <DialogFooter>
              <Button onClick={() => setShownPin(null)}>Done</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {pairing && (
        <Dialog open onOpenChange={(o: boolean) => !o && (setPairing(null), load())}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>Pair “{pairing.name}”</DialogTitle>
              <DialogDescription>
                On the gate phone or tablet, open the Housive Security app, tap “Pair this device” and enter this code. It works once and expires in 15 minutes.
              </DialogDescription>
            </DialogHeader>
            <div className="rounded-md border bg-muted/40 py-4 text-center font-mono text-3xl font-semibold tracking-[0.3em]">{pairing.code}</div>
            <DialogFooter>
              <Button
                onClick={() => {
                  setPairing(null);
                  load();
                }}
              >
                Done
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function ShiftDialog({ guard, onClose, onSave }: { guard: Guard; onClose: () => void; onSave: (b: { shiftStart: string | null; shiftEnd: string | null; shiftDays: string | null }) => void }) {
  const [start, setStart] = useState(guard.shiftStart || '08:00');
  const [end, setEnd] = useState(guard.shiftEnd || '20:00');
  const [days, setDays] = useState<string[]>(guard.shiftDays ? guard.shiftDays.split(',') : []);
  const toggle = (d: string) => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d]);
  return (
    <Dialog open onOpenChange={(o: boolean) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Duty time for {guard.name.replace(/\s*\(.*\)$/, '')}</DialogTitle>
          <DialogDescription>India time. A night shift can end the next morning (e.g. 20:00 to 08:00).</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="sh-start">Starts</Label>
            <Input id="sh-start" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sh-end">Ends</Label>
            <Input id="sh-end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          </div>
          <div className="col-span-2 space-y-1.5">
            <Label>Days (none ticked = every day)</Label>
            <div className="flex flex-wrap gap-1.5">
              {DAYS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => toggle(d)}
                  className={`rounded border px-2.5 py-1 text-xs ${days.includes(d) ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 dark:border-slate-700'}`}
                  aria-pressed={days.includes(d)}
                >
                  {d.charAt(0) + d.slice(1).toLowerCase()}
                </button>
              ))}
            </div>
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => onSave({ shiftStart: null, shiftEnd: null, shiftDays: null })}>
            Clear
          </Button>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!start || !end} onClick={() => onSave({ shiftStart: start, shiftEnd: end, shiftDays: days.length ? DAYS.filter((d) => days.includes(d)).join(',') : null })}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function NewDeviceDialog({ onClose, onSave }: { onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState('');
  return (
    <Dialog open onOpenChange={(o: boolean) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Pair a gate device</DialogTitle>
          <DialogDescription>Name it so you can tell devices apart.</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="dev-name">Device name</Label>
          <Input id="dev-name" value={name} placeholder="e.g. Main gate tablet" onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!name.trim()} onClick={() => onSave(name.trim())}>
            Get pairing code
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
