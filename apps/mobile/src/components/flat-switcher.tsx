import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Chips, Ionicons, T } from '@/components/ui';
import { RELATION_LABEL, flatTitle, useFlats } from '@/lib/flats';
import { C } from '@/lib/theme';

/**
 * The flat name at the top of Home. With several flats it is a picker: each flat with how the person is linked to
 * it (owner, rented out, tenant), plus "All flats" for combined dues.
 */
export function FlatSwitcher() {
  const { flats, selected, select } = useFlats();
  const [open, setOpen] = useState(false);
  const many = flats.length > 1;
  const title = selected ? flatTitle(selected.flatLabel) : many ? 'All my flats' : ' ';

  return (
    <View style={{ alignItems: 'center', alignSelf: 'stretch' }}>
      <Pressable
        disabled={!many}
        onPress={() => setOpen((o) => !o)}
        accessibilityRole={many ? 'button' : undefined}
        accessibilityLabel={many ? `Flat: ${title}. Change flat` : undefined}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
      >
        <T weight="medium" style={{ fontSize: 24 }} numberOfLines={1}>
          {title}
        </T>
        {many && <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={C.sub} />}
      </Pressable>
      {selected && (many || selected.relation !== 'OWNER_RESIDENT') && <T style={{ color: C.sub, fontSize: 12 }}>{RELATION_LABEL[selected.relation]}</T>}
      {open && many && (
        <View style={{ alignSelf: 'stretch', marginTop: 8, borderRadius: 14, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff', overflow: 'hidden' }}>
          {[null, ...flats].map((f) => {
            const active = (f?.flatId || null) === (selected?.flatId || null);
            return (
              <Pressable
                key={f?.flatId || 'all'}
                onPress={() => {
                  select(f?.flatId || null);
                  setOpen(false);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: active ? C.card : '#fff', borderTopWidth: f ? 1 : 0, borderTopColor: C.line }}
              >
                <Ionicons name={f ? (f.relation === 'TENANT' ? 'key-outline' : 'home-outline') : 'albums-outline'} size={18} color={C.orangeDeep} />
                <View style={{ flex: 1 }}>
                  <T weight={active ? 'medium' : 'regular'}>{f ? flatTitle(f.flatLabel) : 'All my flats'}</T>
                  <T style={{ color: C.sub, fontSize: 12 }}>{f ? RELATION_LABEL[f.relation] : 'Dues and updates for every flat together'}</T>
                </View>
                {active && <Ionicons name="checkmark" size={18} color={C.orangeDeep} />}
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

/** A row of chips to change the flat on list screens (shown only to people with several flats). */
export function FlatChips() {
  const { flats, selected, select } = useFlats();
  if (flats.length < 2) return null;
  return (
    <Chips
      value={selected?.flatId || 'all'}
      onChange={(k) => select(k === 'all' ? null : k)}
      options={[{ key: 'all', label: 'All flats' }, ...flats.map((f) => ({ key: f.flatId, label: flatTitle(f.flatLabel) + (f.relation === 'OWNER_LET' ? ' · let' : f.relation === 'TENANT' ? ' · rented' : '') }))]}
    />
  );
}
