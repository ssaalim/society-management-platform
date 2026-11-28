import React, { useState } from 'react';
import { View } from 'react-native';
import { Badge, Body, Button, Card, ErrorBox, Header, Input, Ionicons, T } from '@/components/ui';
import { api, errMsg } from '@/lib/api';
import { C, shortDate, timeOf } from '@/lib/theme';

interface Result {
  query: string;
  registered: { id: string; number: string; type: string | null; makeModel: string | null; flatLabel: string | null; parkingSlot: string | null; owners: string[]; tenants: string[] }[];
  recentGateEntries: { id: string; vehicleNumber: string; name: string; status: string; entryTime: string; flatLabel: string | null }[];
}

/** Whose vehicle is this? Type all or part of the number plate. */
export default function VehicleSearch() {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [r, setR] = useState<Result | null>(null);

  const search = async () => {
    setBusy(true);
    setErr(null);
    try {
      setR(await api<Result>(`/vehicles/lookup?q=${encodeURIComponent(q)}`));
    } catch (e) {
      setErr(errMsg(e));
      setR(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <Header title="Vehicle search" />
      <Body>
        <Input
          value={q}
          onChangeText={(t) => setQ(t.toUpperCase())}
          placeholder="MH 04 AB 1234 or just 1234"
          autoCapitalize="characters"
          autoCorrect={false}
          autoFocus
          onSubmitEditing={search}
          style={{ fontSize: 20, letterSpacing: 2, height: 56 }}
        />
        <Button label="Search" icon="search" busy={busy} disabled={q.replace(/[^A-Z0-9]/g, '').length < 3} onPress={search} />
        {err && <ErrorBox text={err} />}
        {r && (
          <>
            {r.registered.length === 0 ? (
              <Card style={{ backgroundColor: '#FFF7E6', borderColor: C.orangeLine }}>
                <T weight="medium">Not a resident's vehicle</T>
                <T style={{ color: C.sub }}>No registered vehicle matches “{r.query}”. Log it as a visitor's vehicle.</T>
              </Card>
            ) : (
              r.registered.map((v) => (
                <Card key={v.id} style={{ gap: 4 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Ionicons name="car-outline" size={26} color={C.orangeDeep} />
                    <T weight="semibold" style={{ fontSize: 19, letterSpacing: 1, flex: 1 }}>
                      {v.number}
                    </T>
                    <Badge label="Registered" tone="green" />
                  </View>
                  <T weight="medium" style={{ fontSize: 16 }}>
                    {v.flatLabel ? `Flat ${v.flatLabel}` : 'No flat linked'}
                  </T>
                  <T style={{ color: C.sub }}>
                    {[...v.owners.map((n) => `${n} (owner)`), ...v.tenants.map((n) => `${n} (tenant)`)].join(', ') || 'No resident on record'}
                  </T>
                  <T style={{ color: C.sub, fontSize: 13 }}>{[v.makeModel, v.parkingSlot ? `Parking ${v.parkingSlot}` : null].filter(Boolean).join(' · ')}</T>
                </Card>
              ))
            )}
            {r.recentGateEntries.length > 0 && (
              <Card style={{ gap: 6 }}>
                <T weight="medium">Recent gate entries</T>
                {r.recentGateEntries.map((g) => (
                  <View key={g.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                    <T style={{ flex: 1, fontSize: 13 }}>
                      {g.vehicleNumber} · {g.name}
                      {g.flatLabel ? ` → ${g.flatLabel}` : ''}
                    </T>
                    <T style={{ color: C.sub, fontSize: 12 }}>
                      {shortDate(g.entryTime)} {timeOf(g.entryTime)}
                      {g.status === 'INSIDE' ? ' · inside' : ''}
                    </T>
                  </View>
                ))}
              </Card>
            )}
          </>
        )}
      </Body>
    </View>
  );
}
