import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Body, Button, Card, ErrorBox, Field, Header, Input, T } from '@/components/ui';
import { notify } from '@/components/visitors';
import { api, errMsg } from '@/lib/api';
import { C } from '@/lib/theme';

const digits = (t: string) => t.replace(/\D/g, '').slice(0, 4);

/** A guard changes their own 4-digit gate PIN. The office can still reset it from the website. */
export default function ChangePin() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const mismatch = again.length === 4 && next !== again;

  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api('/guards/me/pin', { method: 'POST', body: { currentPin: current, newPin: next } });
      notify('PIN changed', 'Use your new PIN next time you sign in at the gate.');
      router.back();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <Header title="Change my PIN" />
      <Body style={{ maxWidth: 520, width: '100%', alignSelf: 'center' }}>
        <Card style={{ gap: 12 }}>
          <Field label="Current PIN">
            <Input value={current} onChangeText={(t) => setCurrent(digits(t))} keyboardType="number-pad" secureTextEntry maxLength={4} placeholder="••••" />
          </Field>
          <Field label="New PIN" hint="4 digits. Avoid easy ones like 1234 or 1111.">
            <Input value={next} onChangeText={(t) => setNext(digits(t))} keyboardType="number-pad" secureTextEntry maxLength={4} placeholder="••••" />
          </Field>
          <Field label="New PIN again">
            <Input value={again} onChangeText={(t) => setAgain(digits(t))} keyboardType="number-pad" secureTextEntry maxLength={4} placeholder="••••" />
          </Field>
          {mismatch && <T style={{ color: C.red, fontSize: 13 }}>The new PINs do not match.</T>}
          {err && <ErrorBox text={err} />}
          <Button label="Change PIN" busy={busy} disabled={current.length !== 4 || next.length !== 4 || next !== again} onPress={save} />
        </Card>
        <T style={{ color: C.faint, fontSize: 12, textAlign: 'center' }}>Forgot your PIN? The society office can make a new one from the website.</T>
      </Body>
    </View>
  );
}
