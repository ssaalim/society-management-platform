import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Body, Button, Card, Chips, ErrorBox, Field, Header, Input, Ionicons, T } from '@/components/ui';
import { api, errMsg } from '@/lib/api';
import { C, todayISO } from '@/lib/theme';

const KINDS = [
  { key: 'GOVT_VISIT', label: 'Govt dept visit' },
  { key: 'HOSPITAL_DRIVE', label: 'Hospital drive' },
  { key: 'MEDICAL_CAMP', label: 'Medical camp' },
  { key: 'BLOOD_DRIVE', label: 'Blood donation' },
  { key: 'OTHER', label: 'Other' },
] as const;
const DURATIONS = [
  { key: '1', label: '1 hour' },
  { key: '2', label: '2 hours' },
  { key: '4', label: '4 hours' },
  { key: '8', label: 'Full day' },
] as const;

const tomorrowISO = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(Date.now() + 86400_000));
const nowHHMM = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());

/** Tell every resident about a planned or sudden visit or drive (municipal inspection, hospital drive, camps…). */
export default function GateNotice() {
  const [kind, setKind] = useState<(typeof KINDS)[number]['key']>('GOVT_VISIT');
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [location, setLocation] = useState('');
  const [sudden, setSudden] = useState(true);
  const [day, setDay] = useState<'today' | 'tomorrow' | 'date'>('today');
  const [date, setDate] = useState(todayISO());
  const [time, setTime] = useState(nowHHMM());
  const [hours, setHours] = useState<(typeof DURATIONS)[number]['key']>('2');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const send = async () => {
    const d = day === 'today' ? todayISO() : day === 'tomorrow' ? tomorrowISO() : date;
    const t = sudden ? nowHHMM() : time;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) {
      setErr('Use a date like 2026-12-01 and a 24-hour time like 10:30.');
      return;
    }
    const start = new Date(`${d}T${t}:00+05:30`);
    const end = new Date(start.getTime() + Number(hours) * 3600_000);
    setBusy(true);
    setErr(null);
    try {
      await api('/security/notices', {
        method: 'POST',
        body: { kind, title: title.trim(), details: details.trim() || null, location: location.trim() || null, startsAt: start.toISOString(), endsAt: end.toISOString(), sudden },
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
        <Header title="Visit / drive notice" />
        <Body>
          <Card style={{ backgroundColor: C.greenSoft, borderColor: '#BFE3CA', gap: 10 }}>
            <T weight="medium">Notice sent to every resident.</T>
            <Button label="Back to gate desk" onPress={() => (router.canGoBack() ? router.back() : router.replace('/gate'))} />
          </Card>
        </Body>
      </View>
    );

  return (
    <View style={{ flex: 1 }}>
      <Header title="Visit / drive notice" />
      <Body style={{ maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        {err && <ErrorBox text={err} />}
        <Field label="Type">
          <Chips value={kind} onChange={setKind} options={KINDS as any} />
        </Field>
        <Field label="Title">
          <Input value={title} onChangeText={setTitle} placeholder="e.g. BMC water inspection team, Lilavati blood donation camp" />
        </Field>
        <Pressable onPress={() => setSudden(!sudden)} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }} accessibilityRole="checkbox" accessibilityState={{ checked: sudden }}>
          <Ionicons name={sudden ? 'checkbox' : 'square-outline'} size={24} color={sudden ? C.orangeDeep : C.faint} />
          <T style={{ flex: 1 }}>Happening now (sudden visit)</T>
        </Pressable>
        {!sudden && (
          <>
            <Field label="Day">
              <Chips
                value={day}
                onChange={setDay}
                options={[
                  { key: 'today', label: 'Today' },
                  { key: 'tomorrow', label: 'Tomorrow' },
                  { key: 'date', label: 'Pick a date' },
                ]}
              />
              {day === 'date' && <Input value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" />}
            </Field>
            <Field label="Starts at (24-hour)">
              <Input value={time} onChangeText={setTime} placeholder="10:30" keyboardType="numbers-and-punctuation" />
            </Field>
          </>
        )}
        <Field label="How long">
          <Chips value={hours} onChange={setHours} options={DURATIONS as any} />
        </Field>
        <Field label="Where (optional)">
          <Input value={location} onChangeText={setLocation} placeholder="e.g. Clubhouse, main gate" />
        </Field>
        <Field label="Details (optional)">
          <Input multiline value={details} onChangeText={setDetails} placeholder="What residents should know or do" />
        </Field>
        <Button label="Send to all residents" busy={busy} disabled={!title.trim()} onPress={send} />
      </Body>
    </View>
  );
}
