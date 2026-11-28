import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Body, Button, Card, Chips, ErrorBox, Field, Header, Input, T } from '@/components/ui';
import { CATEGORIES } from '@/components/complaints';
import { FlatPicker } from '@/components/flat-picker';
import { api, errMsg } from '@/lib/api';
import { C } from '@/lib/theme';

const ABOUT = [
  { key: 'COMMON_AREA', label: 'Common area' },
  { key: 'FLAT', label: 'A flat' },
  { key: 'PERSON', label: 'A person' },
] as const;
const AREAS = ['Garden', 'Parking', 'Lift', 'Lobby', 'Terrace', 'Clubhouse', 'Gate', 'Staircase', 'Water tank'];
const PRIORITIES = [
  { key: 'LOW', label: 'Low' },
  { key: 'MEDIUM', label: 'Medium' },
  { key: 'HIGH', label: 'High' },
  { key: 'URGENT', label: 'Urgent' },
] as const;

/** A guard raises a complaint about a common area, a flat or a person. It goes to the office like any complaint. */
export default function GuardComplaint() {
  const [about, setAbout] = useState<(typeof ABOUT)[number]['key']>('COMMON_AREA');
  const [area, setArea] = useState('');
  const [flat, setFlat] = useState<{ id: string; label: string } | null>(null);
  const [person, setPerson] = useState('');
  const [category, setCategory] = useState('Maintenance');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<(typeof PRIORITIES)[number]['key']>('MEDIUM');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const aboutName = about === 'COMMON_AREA' ? area.trim() : about === 'PERSON' ? person.trim() : flat?.label || '';
  const ready = description.trim().length >= 5 && (about === 'FLAT' ? !!flat : !!aboutName);

  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api('/complaints', {
        method: 'POST',
        body: {
          title: about === 'COMMON_AREA' ? `${category}: ${aboutName}` : category,
          description: description.trim(),
          priority,
          flatId: about === 'FLAT' ? flat?.id : undefined,
          aboutType: about,
          aboutName,
        },
      });
      setDone(true);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  if (done)
    return (
      <View style={{ flex: 1 }}>
        <Header title="Complaint" />
        <Body>
          <Card style={{ backgroundColor: C.greenSoft, borderColor: '#BFE3CA', gap: 10 }}>
            <T weight="medium">Complaint sent to the office.</T>
            <Button label="Back to gate desk" onPress={() => (router.canGoBack() ? router.back() : router.replace('/gate'))} />
          </Card>
        </Body>
      </View>
    );

  return (
    <View style={{ flex: 1 }}>
      <Header title="Raise a complaint" />
      <Body style={{ maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        {err && <ErrorBox text={err} />}
        <Field label="About">
          <Chips value={about} onChange={setAbout} options={ABOUT as any} />
        </Field>
        {about === 'COMMON_AREA' && (
          <Field label="Which area">
            <Chips value={area} onChange={setArea} options={AREAS.map((a) => ({ key: a, label: a }))} />
            <Input value={area} onChangeText={setArea} placeholder="Or type the place" />
          </Field>
        )}
        {about === 'FLAT' && (
          <Field label="Which flat">
            <FlatPicker value={flat} onChange={setFlat} />
          </Field>
        )}
        {about === 'PERSON' && (
          <Field label="Who" hint="Name, and their flat or role if known (e.g. delivery person, Flat 302 driver).">
            <Input value={person} onChangeText={setPerson} placeholder="e.g. Car driver of flat 302" />
          </Field>
        )}
        <Field label="Type">
          <Chips value={category} onChange={setCategory} options={CATEGORIES.map((c) => ({ key: c.key, label: c.label }))} />
        </Field>
        <Field label="What happened">
          <Input multiline value={description} onChangeText={setDescription} placeholder="Describe the problem" />
        </Field>
        <Field label="Priority">
          <Chips value={priority} onChange={setPriority} options={PRIORITIES as any} />
        </Field>
        <Button label="Send complaint" busy={busy} disabled={!ready} onPress={submit} />
      </Body>
    </View>
  );
}
