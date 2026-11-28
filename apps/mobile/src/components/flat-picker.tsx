import React, { useMemo, useState } from 'react';
import { Pressable } from 'react-native';
import { Input, T } from './ui';
import { useApi } from '@/lib/use-api';
import { C } from '@/lib/theme';

/** Type to find a flat (security and office): "301", "A1-3"… */
export function FlatPicker({ value, onChange }: { value: { id: string; label: string } | null; onChange: (f: { id: string; label: string } | null) => void }) {
  const { data } = useApi<{ id: string; label: string }[]>('/security/flat-options');
  const [q, setQ] = useState('');
  const hits = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? (data || []).filter((f) => f.label.toLowerCase().includes(t)).slice(0, 8) : [];
  }, [data, q]);
  if (value)
    return (
      <Pressable onPress={() => onChange(null)} style={{ flexDirection: 'row', justifyContent: 'space-between', borderWidth: 1, borderColor: C.orange, borderRadius: 12, padding: 14 }}>
        <T weight="medium">Flat {value.label}</T>
        <T style={{ color: C.orangeDeep }}>Change</T>
      </Pressable>
    );
  return (
    <>
      <Input value={q} onChangeText={setQ} placeholder="Flat number, e.g. 301" />
      {hits.map((f) => (
        <Pressable key={f.id} onPress={() => onChange(f)} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line }}>
          <T>Flat {f.label}</T>
        </Pressable>
      ))}
    </>
  );
}
