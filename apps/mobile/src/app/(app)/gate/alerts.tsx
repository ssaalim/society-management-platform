import React, { useState } from 'react';
import { View } from 'react-native';
import { Badge, Body, Button, Card, Empty, Header, Segmented, T } from '@/components/ui';
import { notify } from '@/components/visitors';
import { api, errMsg } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { C, shortDate, timeOf } from '@/lib/theme';

interface Alert {
  id: string;
  kind: 'ALERT' | 'DISPUTE' | 'SOS';
  severity: string;
  title: string;
  details: string | null;
  location: string | null;
  flatLabel: string | null;
  peopleInvolved: string | null;
  status: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
  raisedByName: string | null;
  acknowledgedByName: string | null;
  resolutionNote: string | null;
  createdAt: string;
}

const KIND: Record<string, string> = { ALERT: 'Alert', DISPUTE: 'Dispute', SOS: 'SOS' };

/** Alerts, disputes and SOS: take one up, or close it with a note. */
export default function Alerts() {
  const [scope, setScope] = useState<'open' | 'all'>('open');
  const { data, error, loading, reload } = useApi<Alert[]>(`/security/alerts?scope=${scope}`);
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (a: Alert, path: 'acknowledge' | 'resolve') => {
    let note: string | null = null;
    if (path === 'resolve' && typeof window !== 'undefined' && typeof window.prompt === 'function') note = window.prompt('How was it resolved? (optional)') || null;
    setBusy(a.id);
    try {
      await api(`/security/alerts/${a.id}/${path}`, { method: 'POST', body: path === 'resolve' ? { note } : undefined });
      await reload();
    } catch (e) {
      notify('That did not work', errMsg(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <Header title="Alerts">
        <Segmented
          value={scope}
          onChange={setScope}
          options={[
            { key: 'open', label: 'Open' },
            { key: 'all', label: 'Last 90 days' },
          ]}
        />
      </Header>
      <Body loading={loading && !data} error={error} onRefresh={reload} style={{ maxWidth: 900, width: '100%', alignSelf: 'center' }}>
        {data && !data.length && <Empty icon="shield-checkmark-outline" text={scope === 'open' ? 'Nothing open. All quiet.' : 'No alerts in the last 90 days.'} />}
        {(data || []).map((a) => (
          <Card key={a.id} style={{ gap: 6, borderColor: a.kind === 'SOS' && a.status !== 'RESOLVED' ? '#F8C9CB' : C.line }}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <Badge label={KIND[a.kind]} tone={a.kind === 'SOS' ? 'red' : a.kind === 'DISPUTE' ? 'purple' : 'orange'} />
              <Badge label={a.status === 'OPEN' ? 'Open' : a.status === 'ACKNOWLEDGED' ? 'Being handled' : 'Closed'} tone={a.status === 'RESOLVED' ? 'green' : a.status === 'OPEN' ? 'red' : 'orange'} />
              <T style={{ color: C.faint, fontSize: 12 }}>
                {shortDate(a.createdAt)} {timeOf(a.createdAt)}
              </T>
            </View>
            <T weight="medium" style={{ fontSize: 16 }}>
              {a.title}
            </T>
            {(a.location || a.flatLabel) && <T style={{ color: C.sub }}>{[a.flatLabel ? `Flat ${a.flatLabel}` : null, a.location].filter(Boolean).join(' · ')}</T>}
            {a.peopleInvolved && <T style={{ color: C.sub }}>People: {a.peopleInvolved}</T>}
            {a.details && <T style={{ color: C.sub }}>{a.details}</T>}
            <T style={{ color: C.faint, fontSize: 12 }}>
              Raised by {a.raisedByName || 'someone'}
              {a.acknowledgedByName ? ` · taken up by ${a.acknowledgedByName}` : ''}
            </T>
            {a.resolutionNote && <T style={{ fontSize: 13 }}>Resolution: {a.resolutionNote}</T>}
            {a.status !== 'RESOLVED' && (
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                {a.status === 'OPEN' && <Button label="I'm on it" small style={{ flex: 1 }} busy={busy === a.id} onPress={() => act(a, 'acknowledge')} />}
                <Button label="Close" small variant="outline" style={{ flex: 1 }} disabled={busy === a.id} onPress={() => act(a, 'resolve')} />
              </View>
            )}
          </Card>
        ))}
      </Body>
    </View>
  );
}
