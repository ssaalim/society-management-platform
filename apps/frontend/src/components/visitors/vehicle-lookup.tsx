'use client';

import React, { useState } from 'react';
import { Car, Loader2, Search } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { errText, fmtDateTime } from './visitor-utils';

interface Registered {
  id: string;
  number: string;
  type: string | null;
  makeModel: string | null;
  flatLabel: string | null;
  parkingSlot: string | null;
  owners: string[];
  tenants: string[];
}
interface GateEntry {
  id: string;
  vehicleNumber: string;
  name: string;
  type: string;
  status: string;
  entryTime: string;
  exitTime: string | null;
  flatLabel: string | null;
}

const TYPE: Record<string, string> = { TWO_WHEELER: 'Two-wheeler', FOUR_WHEELER: 'Car', CAR: 'Car', BIKE: 'Two-wheeler' };

/** Whose vehicle is this? Search by full or partial number plate (spaces and dashes don't matter). */
export function VehicleLookup() {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ query: string; registered: Registered[]; recentGateEntries: GateEntry[] } | null>(null);

  const search = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiClient.get('/vehicles/lookup', { params: { q } });
      setResult(res.data.data);
    } catch (err) {
      setError(errText(err, 'Could not search.'));
      setResult(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4">
          <form onSubmit={search} className="flex flex-wrap gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                autoFocus
                className="pl-8 font-mono uppercase tracking-wider"
                placeholder="e.g. MH 04 AB 1234, or just 1234"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                aria-label="Vehicle number"
              />
            </div>
            <Button type="submit" disabled={busy || q.replace(/[^a-z0-9]/gi, '').length < 3}>
              {busy ? <Loader2 className="animate-spin" /> : <Search />} Search
            </Button>
          </form>
          {error && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
        </CardContent>
      </Card>

      {result && (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Registered in the society</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {result.registered.length === 0 ? (
                <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                  No registered vehicle matches “{result.query}”. It does not belong to a resident (or was never registered).
                </div>
              ) : (
                result.registered.map((v) => (
                  <div key={v.id} className="flex flex-wrap items-center gap-3 rounded-md border p-3">
                    <Car className="h-6 w-6 text-indigo-500" />
                    <div className="min-w-0 flex-1">
                      <div className="font-mono text-base font-semibold tracking-wider">{v.number}</div>
                      <div className="text-xs text-muted-foreground">
                        {[TYPE[v.type || ''] || v.type, v.makeModel].filter(Boolean).join(' · ')}
                        {v.parkingSlot ? ` · Parking ${v.parkingSlot}` : ''}
                      </div>
                    </div>
                    <div className="text-right text-sm">
                      <div className="font-medium">{v.flatLabel ? `Flat ${v.flatLabel}` : 'No flat linked'}</div>
                      <div className="text-xs text-muted-foreground">
                        {[...v.owners.map((n) => `${n} (owner)`), ...v.tenants.map((n) => `${n} (tenant)`)].join(', ') || 'No resident on record'}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Recent gate entries with this number</CardTitle>
              <CardDescription>Last 90 days, including visitors' vehicles.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-1.5">
              {result.recentGateEntries.length === 0 ? (
                <p className="text-sm text-muted-foreground">None.</p>
              ) : (
                result.recentGateEntries.map((g) => (
                  <div key={g.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
                    <span>
                      <span className="font-mono">{g.vehicleNumber}</span> · {g.name}
                      {g.flatLabel ? ` → Flat ${g.flatLabel}` : ''}
                    </span>
                    <span className="flex items-center gap-2 text-xs text-muted-foreground">
                      {fmtDateTime(g.entryTime)}
                      <Badge variant={g.status === 'INSIDE' ? 'success' : 'muted'}>{g.status === 'INSIDE' ? 'Inside now' : g.status.toLowerCase()}</Badge>
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
