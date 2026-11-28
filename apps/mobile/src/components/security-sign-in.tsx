import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Badge, Button, ErrorBox, Field, Input, Ionicons, T } from './ui';
import { api, errMsg } from '@/lib/api';
import { cleanName, useAuth } from '@/lib/auth';
import { forgetPairedDevice, getPairedDevice, PairedDevice, savePairedDevice } from '@/lib/device';
import { C } from '@/lib/theme';

interface DeviceGuard {
  id: string;
  name: string;
  shiftLabel: string;
  onDuty: boolean;
}

const confirm = (title: string, body: string, ok: () => void) => {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${body}`)) ok();
  } else Alert.alert(title, body, [{ text: 'Cancel', style: 'cancel' }, { text: 'Yes', style: 'destructive', onPress: ok }]);
};

/**
 * Housive Security sign-in. A paired gate device shows who is on duty; the guard taps their name and enters their
 * PIN. An unpaired device can be paired with the code from the portal, or a guard can use their own email login.
 */
export function SecuritySignIn() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 720;
  const { signIn, adoptSession } = useAuth();
  const [device, setDevice] = useState<PairedDevice | null | undefined>(undefined);
  const [mode, setMode] = useState<'guards' | 'pair' | 'email'>('guards');
  const [guards, setGuards] = useState<DeviceGuard[] | null>(null);
  const [picked, setPicked] = useState<DeviceGuard | null>(null);
  const [pin, setPin] = useState('');
  const [code, setCode] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const loadGuards = useCallback(async (d: PairedDevice) => {
    try {
      const r = await api<{ guards: DeviceGuard[]; deviceName: string; societyName: string }>('/gate-device/guards', { method: 'POST', body: { deviceToken: d.token } });
      setGuards(r.guards);
      setErr(null);
    } catch (e) {
      setErr(errMsg(e));
      setGuards([]);
    }
  }, []);

  useEffect(() => {
    getPairedDevice().then((d) => {
      setDevice(d);
      setMode(d ? 'guards' : 'pair');
      if (d) loadGuards(d);
    });
  }, [loadGuards]);

  const pair = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ deviceToken: string; deviceName: string; societyName: string }>('/gate-device/pair', { method: 'POST', body: { code } });
      const d = { token: r.deviceToken, deviceName: r.deviceName, societyName: r.societyName };
      await savePairedDevice(d);
      setDevice(d);
      setMode('guards');
      setCode('');
      loadGuards(d);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const signInWithPin = async (fullPin: string) => {
    if (!device || !picked) return;
    setBusy(true);
    setErr(null);
    try {
      const session = await api<any>('/gate-device/sign-in', { method: 'POST', body: { deviceToken: device.token, staffId: picked.id, pin: fullPin } });
      await adoptSession(session);
    } catch (e) {
      setErr(errMsg(e));
      setPin('');
      setBusy(false);
    }
  };

  const press = (k: string) => {
    if (busy) return;
    if (k === 'del') return setPin(pin.slice(0, -1));
    const next = (pin + k).slice(0, 4);
    setPin(next);
    if (next.length === 4) signInWithPin(next);
  };

  const emailSignIn = async () => {
    setBusy(true);
    setErr(null);
    try {
      await signIn(email, password);
    } catch (e) {
      setErr(errMsg(e));
      setBusy(false);
    }
  };

  if (device === undefined) return <View style={{ flex: 1, backgroundColor: C.header }} />;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#EEF2FB' }} contentContainerStyle={[st.page, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 24 }]} keyboardShouldPersistTaps="handled">
      <View style={{ alignItems: 'center', gap: 4, marginBottom: 20 }}>
        <View style={st.logo}>
          <Ionicons name="shield-checkmark" size={40} color="#fff" />
        </View>
        <T weight="semibold" style={{ fontSize: 22, letterSpacing: 2, color: '#24324A' }}>
          HOUSIVE SECURITY
        </T>
        {device && (
          <T style={{ color: C.sub }}>
            {device.deviceName} · {device.societyName}
          </T>
        )}
      </View>

      <View style={[st.sheet, wide && { maxWidth: 640, alignSelf: 'center', width: '100%' }]}>
        {err && <ErrorBox text={err} />}

        {mode === 'guards' && device && !picked && (
          <>
            <T weight="medium" style={{ fontSize: 20, textAlign: 'center' }}>
              Who is on duty?
            </T>
            {!guards && <T style={{ color: C.sub, textAlign: 'center' }}>Loading…</T>}
            {guards && guards.length === 0 && <T style={{ color: C.sub, textAlign: 'center' }}>No guards have a PIN yet. Ask the office to set one in the portal.</T>}
            <View style={[st.grid, wide && { gap: 14 }]}>
              {(guards || []).map((g) => (
                <Pressable
                  key={g.id}
                  onPress={() => {
                    setPicked(g);
                    setPin('');
                    setErr(null);
                  }}
                  style={({ pressed }) => [st.guard, { width: wide ? '31%' : '47%', opacity: g.onDuty ? 1 : 0.55 }, pressed && { opacity: 0.8 }]}
                  accessibilityLabel={`${cleanName(g.name)}${g.onDuty ? ', on duty' : ''}`}
                >
                  <Avatar name={cleanName(g.name)} size={56} />
                  <T weight="medium" style={{ textAlign: 'center' }} numberOfLines={2}>
                    {cleanName(g.name)}
                  </T>
                  <T style={{ color: C.sub, fontSize: 12 }}>{g.shiftLabel}</T>
                  {g.onDuty && <Badge label="On duty" tone="green" style={{ alignSelf: 'center' }} />}
                </Pressable>
              ))}
            </View>
            <View style={st.links}>
              <T style={st.link} onPress={() => device && loadGuards(device)}>
                Refresh
              </T>
              <T style={st.link} onPress={() => setMode('email')}>
                Sign in with email
              </T>
              <T
                style={[st.link, { color: C.red }]}
                onPress={() =>
                  confirm('Unpair this device?', 'Guards will not be able to sign in here until the office pairs it again.', async () => {
                    await forgetPairedDevice();
                    setDevice(null);
                    setGuards(null);
                    setMode('pair');
                  })
                }
              >
                Unpair
              </T>
            </View>
          </>
        )}

        {mode === 'guards' && picked && (
          <View style={{ alignItems: 'center', gap: 14 }}>
            <Avatar name={cleanName(picked.name)} size={72} />
            <T weight="medium" style={{ fontSize: 20 }}>
              {cleanName(picked.name)}
            </T>
            <T style={{ color: C.sub }}>Enter your 4-digit PIN</T>
            <View style={{ flexDirection: 'row', gap: 14 }}>
              {[0, 1, 2, 3].map((i) => (
                <View key={i} style={[st.dot, i < pin.length && { backgroundColor: '#2F5BD3', borderColor: '#2F5BD3' }]} />
              ))}
            </View>
            <View style={st.pad}>
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'back', '0', 'del'].map((k) => (
                <Pressable
                  key={k}
                  onPress={() => (k === 'back' ? (setPicked(null), setPin(''), setErr(null)) : press(k))}
                  style={({ pressed }) => [st.key, (k === 'back' || k === 'del') && { backgroundColor: 'transparent' }, pressed && { opacity: 0.6 }]}
                  accessibilityLabel={k === 'del' ? 'Delete' : k === 'back' ? 'Back' : k}
                >
                  {k === 'del' ? (
                    <Ionicons name="backspace-outline" size={26} color={C.text} />
                  ) : k === 'back' ? (
                    <T style={{ color: C.sub }}>Back</T>
                  ) : (
                    <T weight="medium" style={{ fontSize: 26 }}>
                      {k}
                    </T>
                  )}
                </Pressable>
              ))}
            </View>
            {busy && <T style={{ color: C.sub }}>Signing in…</T>}
          </View>
        )}

        {mode === 'pair' && (
          <>
            <T weight="medium" style={{ fontSize: 20, textAlign: 'center' }}>
              Pair this device
            </T>
            <T style={{ color: C.sub, textAlign: 'center' }}>
              In the society portal: Visitors → Guards & devices → Pair a device. Enter the code it shows. Do this once per gate phone or tablet.
            </T>
            <Input
              value={code}
              onChangeText={(t) => setCode(t.toUpperCase())}
              placeholder="ABCD-1234"
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={9}
              style={{ fontSize: 24, letterSpacing: 6, textAlign: 'center', height: 62 }}
              onSubmitEditing={pair}
            />
            <Button label="Pair device" busy={busy} disabled={code.replace(/[^A-Z0-9]/g, '').length !== 8} onPress={pair} />
            <T style={[st.link, { textAlign: 'center' }]} onPress={() => setMode('email')}>
              Using your own phone? Sign in with email
            </T>
          </>
        )}

        {mode === 'email' && (
          <>
            <T weight="medium" style={{ fontSize: 20, textAlign: 'center' }}>
              Sign in
            </T>
            <Field label="E-mail">
              <Input value={email} onChangeText={setEmail} placeholder="Enter your email" autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
            </Field>
            <Field label="Password">
              <Input value={password} onChangeText={setPassword} placeholder="Enter your password" secureTextEntry autoComplete="password" onSubmitEditing={emailSignIn} />
            </Field>
            <Button label="Sign in" busy={busy} disabled={!email.trim() || !password} onPress={emailSignIn} />
            <T style={[st.link, { textAlign: 'center' }]} onPress={() => setMode(device ? 'guards' : 'pair')}>
              {device ? 'Back to guards on duty' : 'Pair this device instead'}
            </T>
          </>
        )}
      </View>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  page: { flexGrow: 1, paddingHorizontal: 16 },
  logo: { width: 76, height: 76, borderRadius: 22, backgroundColor: '#2F5BD3', alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  sheet: { backgroundColor: '#fff', borderRadius: 24, padding: 22, gap: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  guard: { borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 12, alignItems: 'center', gap: 4, backgroundColor: '#FBFCFF' },
  links: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 18, marginTop: 4 },
  link: { color: '#2F5BD3', textDecorationLine: 'underline' },
  dot: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: '#C9D3EA' },
  pad: { flexDirection: 'row', flexWrap: 'wrap', width: 264, gap: 12, justifyContent: 'center' },
  key: { width: 76, height: 64, borderRadius: 14, backgroundColor: '#F1F4FA', alignItems: 'center', justifyContent: 'center' },
});
