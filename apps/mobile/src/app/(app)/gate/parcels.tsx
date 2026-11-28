import React, { useState } from 'react';
import { View } from 'react-native';
import { Badge, Body, Button, Card, Chips, Empty, ErrorBox, Field, Header, Input, Segmented, T } from '@/components/ui';
import { FlatPicker } from '@/components/flat-picker';
import { notify } from '@/components/visitors';
import { api, errMsg } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { C, shortDate, timeOf } from '@/lib/theme';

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

const CARRIERS = ['Amazon', 'Flipkart', 'Myntra', 'Blue Dart', 'Delhivery', 'India Post', 'DTDC', 'Swiggy / Zomato', 'Other'];

/** Parcels held at the gate: log one (the flat gets a pickup code), hand it over against the code, or return it. */
export default function Parcels() {
  const [tab, setTab] = useState<'gate' | 'recent' | 'new'>('gate');
  const { data, error, loading, reload } = useApi<Parcel[]>(tab === 'new' ? null : `/security/parcels?scope=${tab}`);
  const [flat, setFlat] = useState<{ id: string; label: string } | null>(null);
  const [carrier, setCarrier] = useState('Amazon');
  const [desc, setDesc] = useState('');
  const [recipient, setRecipient] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [handing, setHanding] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [who, setWho] = useState('');

  const log = async () => {
    if (!flat) return;
    setBusy(true);
    setErr(null);
    try {
      await api('/security/parcels', { method: 'POST', body: { flatId: flat.id, carrier, description: desc.trim() || null, recipientName: recipient.trim() || null } });
      notify('Parcel logged', `Flat ${flat.label} has been sent a pickup code.`);
      setFlat(null);
      setDesc('');
      setRecipient('');
      setTab('gate');
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const handOver = async (p: Parcel) => {
    setBusy(true);
    try {
      await api(`/security/parcels/${p.id}/handover`, { method: 'POST', body: { code, collectedByName: who.trim() || null } });
      setHanding(null);
      setCode('');
      setWho('');
      await reload();
    } catch (e) {
      notify('Not handed over', errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const returnIt = async (p: Parcel) => {
    const note = typeof window !== 'undefined' && typeof window.prompt === 'function' ? window.prompt('Why is it being returned? (optional)') : null;
    try {
      await api(`/security/parcels/${p.id}/return`, { method: 'POST', body: { note } });
      await reload();
    } catch (e) {
      notify('That did not work', errMsg(e));
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <Header title="Parcels">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { key: 'gate', label: 'At gate' },
            { key: 'new', label: '+ New' },
            { key: 'recent', label: '30 days' },
          ]}
        />
      </Header>
      <Body loading={tab !== 'new' && loading && !data} error={tab !== 'new' ? error : null} onRefresh={tab !== 'new' ? reload : undefined} style={{ maxWidth: 820, width: '100%', alignSelf: 'center' }}>
        {tab === 'new' ? (
          <>
            {err && <ErrorBox text={err} />}
            <Field label="For flat">
              <FlatPicker value={flat} onChange={setFlat} />
            </Field>
            <Field label="From">
              <Chips value={carrier} onChange={setCarrier} options={CARRIERS.map((c) => ({ key: c, label: c }))} />
            </Field>
            <Field label="What (optional)">
              <Input value={desc} onChangeText={setDesc} placeholder="e.g. Large box, envelope, food" />
            </Field>
            <Field label="Addressed to (optional)">
              <Input value={recipient} onChangeText={setRecipient} placeholder="Name on the label" />
            </Field>
            <Button label="Log parcel and tell the flat" busy={busy} disabled={!flat} onPress={log} />
          </>
        ) : (
          <>
            {data && !data.length && <Empty icon="cube-outline" text={tab === 'gate' ? 'No parcels waiting at the gate.' : 'No parcels in the last 30 days.'} />}
            {(data || []).map((p) => (
              <Card key={p.id} style={{ gap: 4 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <T weight="medium" style={{ fontSize: 16, flex: 1 }}>
                    Flat {p.flatLabel} · {p.carrier || 'Parcel'}
                  </T>
                  <Badge label={p.status === 'AT_GATE' ? 'At gate' : p.status === 'COLLECTED' ? 'Collected' : 'Returned'} tone={p.status === 'AT_GATE' ? 'orange' : p.status === 'COLLECTED' ? 'green' : 'grey'} />
                </View>
                {(p.description || p.recipientName) && <T style={{ color: C.sub }}>{[p.description, p.recipientName ? `for ${p.recipientName}` : null].filter(Boolean).join(' · ')}</T>}
                <T style={{ color: C.faint, fontSize: 12 }}>
                  Received {shortDate(p.receivedAt)} {timeOf(p.receivedAt)}
                  {p.receivedByName ? ` by ${p.receivedByName}` : ''}
                  {p.collectedByName ? ` · collected by ${p.collectedByName}` : ''}
                  {p.note ? ` · ${p.note}` : ''}
                </T>
                {p.status === 'AT_GATE' &&
                  (handing === p.id ? (
                    <View style={{ gap: 8, marginTop: 6 }}>
                      <Input value={code} onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 4))} placeholder="Pickup code from the resident" keyboardType="number-pad" maxLength={4} />
                      <Input value={who} onChangeText={setWho} placeholder="Collected by (name, optional)" />
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <Button label="Cancel" small variant="outline" style={{ flex: 1 }} onPress={() => setHanding(null)} />
                        <Button label="Hand over" small style={{ flex: 1 }} busy={busy} disabled={code.length !== 4} onPress={() => handOver(p)} />
                      </View>
                    </View>
                  ) : (
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                      <Button label="Hand over" small style={{ flex: 1 }} onPress={() => (setHanding(p.id), setCode(''), setWho(''))} />
                      <Button label="Return" small variant="outline" style={{ flex: 1 }} onPress={() => returnIt(p)} />
                    </View>
                  ))}
              </Card>
            ))}
          </>
        )}
      </Body>
    </View>
  );
}
