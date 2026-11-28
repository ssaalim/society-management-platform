import React, { useState } from 'react';
import { View } from 'react-native';
import { Badge, Body, Button, Card, Chips, Empty, ErrorBox, Header, Input, T } from '@/components/ui';
import { api, errMsg } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { C, shortDate, timeOf } from '@/lib/theme';

interface Entry {
  id: string;
  kind: 'HANDOVER' | 'NOTE';
  text: string;
  authorName: string | null;
  createdAt: string;
}

/** The gate log book: notes for the next shift (handover) and for the record. Last 7 days. */
export default function Logbook() {
  const { data, error, loading, reload } = useApi<Entry[]>('/security/logbook');
  const [kind, setKind] = useState<'HANDOVER' | 'NOTE'>('HANDOVER');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const add = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api('/security/logbook', { method: 'POST', body: { kind, text: text.trim() } });
      setText('');
      await reload();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <Header title="Log book" />
      <Body loading={loading && !data} error={error} onRefresh={reload} style={{ maxWidth: 820, width: '100%', alignSelf: 'center' }}>
        <Card style={{ gap: 10 }}>
          <Chips
            value={kind}
            onChange={setKind}
            options={[
              { key: 'HANDOVER', label: 'Shift handover' },
              { key: 'NOTE', label: 'Note' },
            ]}
          />
          <Input
            multiline
            value={text}
            onChangeText={setText}
            placeholder={kind === 'HANDOVER' ? 'What the next shift should know: pending visitors, keys, issues…' : 'Anything worth recording'}
          />
          {err && <ErrorBox text={err} />}
          <Button label={kind === 'HANDOVER' ? 'Hand over shift' : 'Add note'} busy={busy} disabled={!text.trim()} onPress={add} />
        </Card>
        {data && !data.length && <Empty icon="book-outline" text="Nothing written in the last 7 days." />}
        {(data || []).map((e) => (
          <Card key={e.id} style={{ gap: 4, backgroundColor: e.kind === 'HANDOVER' ? '#F5F8FF' : '#fff' }}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <Badge label={e.kind === 'HANDOVER' ? 'Handover' : 'Note'} tone={e.kind === 'HANDOVER' ? 'purple' : 'grey'} />
              <T style={{ color: C.faint, fontSize: 12 }}>
                {shortDate(e.createdAt)} {timeOf(e.createdAt)}
                {e.authorName ? ` · ${e.authorName}` : ''}
              </T>
            </View>
            <T>{e.text}</T>
          </Card>
        ))}
      </Body>
    </View>
  );
}
