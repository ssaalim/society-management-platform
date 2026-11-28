import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Body, Button, Card, Chips, ErrorBox, Field, Header, Input, Ionicons, T } from '@/components/ui';
import { FlatPicker } from '@/components/flat-picker';
import { api, errMsg } from '@/lib/api';
import { C } from '@/lib/theme';

type Kind = 'ALERT' | 'DISPUTE' | 'SOS';
const TITLES: Record<Kind, string> = { ALERT: 'Raise an alert', DISPUTE: 'Report a dispute', SOS: 'SOS emergency' };
const SOS_QUICK = ['Fire / smoke', 'Medical emergency', 'Intruder / theft', 'Gas leak', 'Lift stuck with people', 'Fight / violence'];
const SEVERITY = [
  { key: 'LOW', label: 'Low' },
  { key: 'MEDIUM', label: 'Medium' },
  { key: 'HIGH', label: 'High' },
  { key: 'CRITICAL', label: 'Critical' },
] as const;

/** Alerts, disputes and SOS from the gate. SOS goes out immediately to the office, committee and security. */
export default function RaiseAlert() {
  const { kind: k } = useLocalSearchParams<{ kind?: string }>();
  const kind: Kind = k === 'SOS' || k === 'DISPUTE' ? k : 'ALERT';
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [location, setLocation] = useState('');
  const [people, setPeople] = useState('');
  const [flat, setFlat] = useState<{ id: string; label: string } | null>(null);
  const [severity, setSeverity] = useState<(typeof SEVERITY)[number]['key']>('MEDIUM');
  const [notifyResidents, setNotifyResidents] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const send = async (quickTitle?: string) => {
    setBusy(true);
    setErr(null);
    try {
      await api('/security/alerts', {
        method: 'POST',
        body: {
          kind,
          severity: kind === 'SOS' ? 'CRITICAL' : severity,
          title: (quickTitle || title).trim(),
          details: details.trim() || null,
          location: location.trim() || null,
          peopleInvolved: people.trim() || null,
          flatId: flat?.id || null,
          notifyResidents,
        },
      });
      setSent(true);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  if (sent)
    return (
      <View style={{ flex: 1 }}>
        <Header title={TITLES[kind]} />
        <Body>
          <Card style={{ backgroundColor: kind === 'SOS' ? C.redSoft : C.greenSoft, borderColor: kind === 'SOS' ? '#F8C9CB' : '#BFE3CA', gap: 10 }}>
            <T weight="medium">{kind === 'SOS' ? 'SOS sent. The office, committee and security have been alerted.' : 'Sent to the office and committee.'}</T>
            {kind === 'SOS' && <T style={{ color: C.sub }}>For fire, medical or police help also call 112.</T>}
            <Button label="Back to gate desk" onPress={() => (router.canGoBack() ? router.back() : router.replace('/gate'))} />
          </Card>
        </Body>
      </View>
    );

  return (
    <View style={{ flex: 1 }}>
      <Header title={TITLES[kind]} />
      <Body style={{ maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        {err && <ErrorBox text={err} />}
        {kind === 'SOS' && (
          <>
            <T style={{ color: C.sub }}>Tap what is happening to send the SOS right away. Add details after if you can.</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {SOS_QUICK.map((q) => (
                <Pressable
                  key={q}
                  disabled={busy}
                  onPress={() => send(q)}
                  style={({ pressed }) => [{ width: '47%', flexGrow: 1, backgroundColor: C.red, borderRadius: 14, padding: 16, alignItems: 'center' }, pressed && { opacity: 0.8 }]}
                  accessibilityLabel={`Send SOS: ${q}`}
                >
                  <T weight="medium" style={{ color: '#fff', textAlign: 'center' }}>
                    {q}
                  </T>
                </Pressable>
              ))}
            </View>
            <T style={{ color: C.sub, marginTop: 8 }}>Or describe it:</T>
          </>
        )}
        <Field label={kind === 'DISPUTE' ? 'What is the dispute about' : 'What is happening'}>
          <Input value={title} onChangeText={setTitle} placeholder={kind === 'DISPUTE' ? 'e.g. Argument over parking spot' : 'e.g. Water leaking in basement'} />
        </Field>
        <Field label="Where (optional)">
          <Input value={location} onChangeText={setLocation} placeholder="e.g. Basement 1, B wing lobby" />
        </Field>
        <Field label="Flat involved (optional)">
          <FlatPicker value={flat} onChange={setFlat} />
        </Field>
        {kind === 'DISPUTE' && (
          <Field label="People involved">
            <Input value={people} onChangeText={setPeople} placeholder="e.g. Flat 301 resident and a delivery person" />
          </Field>
        )}
        {kind === 'ALERT' && (
          <Field label="How serious">
            <Chips value={severity} onChange={setSeverity} options={SEVERITY as any} />
          </Field>
        )}
        <Field label="Details (optional)">
          <Input multiline value={details} onChangeText={setDetails} placeholder="Anything that helps" />
        </Field>
        {kind !== 'DISPUTE' && (
          <Pressable onPress={() => setNotifyResidents(!notifyResidents)} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }} accessibilityRole="checkbox" accessibilityState={{ checked: notifyResidents }}>
            <Ionicons name={notifyResidents ? 'checkbox' : 'square-outline'} size={24} color={notifyResidents ? C.red : C.faint} />
            <T style={{ flex: 1 }}>Also tell every resident (fire, gas leak, evacuation)</T>
          </Pressable>
        )}
        <Button label={kind === 'SOS' ? 'Send SOS' : 'Send'} busy={busy} disabled={!title.trim()} onPress={() => send()} />
      </Body>
    </View>
  );
}
