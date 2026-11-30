import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router, Href } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Body, Header, IconBubble, IconName, Ionicons, SearchBox, T } from '@/components/ui';
import { cleanName, useAuth } from '@/lib/auth';
import { useApi } from '@/lib/use-api';
import { useFlats } from '@/lib/flats';
import { FlatSwitcher } from '@/components/flat-switcher';
import { C, TILE_BG, rupees, shortDate, timeOf } from '@/lib/theme';

const TILES: { label: string; icon: IconName; color: string; href: Href; keywords: string }[] = [
  { label: 'My Society', icon: 'business', color: '#E6A23C', href: '/society', keywords: 'society wing flats residents directory' },
  { label: 'Committee', icon: 'people', color: '#4FA77A', href: '/committee', keywords: 'committee president secretary treasurer' },
  { label: 'My Visitors', icon: 'person-circle', color: '#5B7CFA', href: '/visitors', keywords: 'visitors guests approve' },
  { label: 'Events', icon: 'calendar', color: '#9B6BE8', href: '/events', keywords: 'events meetings agm notice' },
  { label: 'Complaints', icon: 'mail-unread', color: '#E5484D', href: '/complaints', keywords: 'complaints issue problem repair' },
  { label: 'Maintenance', icon: 'construct', color: '#E8768A', href: '/maintenance', keywords: 'maintenance bill pay dues' },
];

interface Bill {
  id: string;
  flatId: string;
  remainingBalance: string;
  status: string;
  dueDate: string;
}

export default function Home() {
  const { user } = useAuth();
  const [q, setQ] = useState('');
  const { inView } = useFlats();
  const bills = useApi<Bill[]>('/maintenance?mine=true');
  const notes = useApi<{ list: { id: string; status: string }[] }>('/notifications/my-notifications');
  const parcels = useApi<{ id: string; flatId: string; carrier: string | null; description: string | null; status: string; pickupCode?: string; flatLabel: string }[]>('/security/parcels/mine');
  const notices = useApi<{ id: string; kindLabel: string; title: string; startsAt: string; endsAt: string | null; location: string | null; sudden: boolean }[]>('/security/notices');

  // Dues and parcels follow the flat picked at the top (or all flats).
  const myBills = (bills.data || []).filter((b) => inView(b.flatId));
  const myParcels = (parcels.data || []).filter((p) => inView(p.flatId));
  const due = myBills.filter((b) => b.status !== 'PAID').reduce((n, b) => n + Number(b.remainingBalance || 0), 0);
  const nextDue = myBills.filter((b) => b.status !== 'PAID').sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
  const unread = (notes.data?.list || []).filter((n) => n.status !== 'READ').length;
  const tiles = q.trim() ? TILES.filter((t) => `${t.label} ${t.keywords}`.toLowerCase().includes(q.trim().toLowerCase())) : TILES;

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <Header back={false} big>
        <View style={st.topRow}>
          <Pressable onPress={() => router.push('/menu')} hitSlop={10} accessibilityLabel="Menu">
            <Ionicons name="menu" size={30} color={C.text} />
          </Pressable>
          <View style={{ alignItems: 'center', flex: 1 }}>
            <T style={{ color: C.sub, fontSize: 17 }}>Hello {cleanName(user?.name).split(' ')[0] || 'there'}!</T>
            <FlatSwitcher />
          </View>
          <Pressable onPress={() => router.push('/notifications')} style={st.bell} accessibilityLabel={`Notifications${unread ? `, ${unread} unread` : ''}`}>
            <Ionicons name="notifications-outline" size={22} color={C.text} />
            {unread > 0 && <View style={st.dot} />}
          </Pressable>
        </View>
        <SearchBox placeholder="What are you looking for?" value={q} onChangeText={setQ} />
      </Header>
      <Body
        onRefresh={() => {
          bills.reload();
          notes.reload();
          notices.reload();
          parcels.reload();
        }}
      >
        <Pressable onPress={() => router.push(due > 0 ? '/maintenance' : '/events')}>
          <LinearGradient colors={due > 0 ? ['#2B2350', '#4B2F6B'] : ['#2E3A59', '#3C5A8A']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={st.banner}>
            <View style={{ flex: 1, gap: 4 }}>
              <T style={{ color: '#F6C77A', fontSize: 13 }}>{due > 0 ? 'Maintenance' : 'Welcome'}</T>
              <T weight="semibold" style={{ color: '#fff', fontSize: 20 }}>
                {due > 0 ? `${rupees(due)} due` : 'All dues are clear'}
              </T>
              <T style={{ color: '#D8D4F0', fontSize: 13 }}>
                {due > 0 ? `${nextDue ? `Due by ${shortDate(nextDue.dueDate)} · ` : ''}Tap to pay` : 'See what is happening in your society'}
              </T>
            </View>
            <Ionicons name={due > 0 ? 'wallet-outline' : 'sparkles-outline'} size={56} color="rgba(255,255,255,0.25)" />
          </LinearGradient>
        </Pressable>

        {myParcels
          .filter((p) => p.status === 'AT_GATE')
          .map((p) => (
            <View key={p.id} style={[st.notice, { backgroundColor: '#ECFEFF', borderColor: '#A5F3FC' }]}>
              <Ionicons name="cube-outline" size={22} color="#0E7490" />
              <View style={{ flex: 1 }}>
                <T style={{ color: '#0E7490', fontSize: 12 }}>Parcel waiting at the gate</T>
                <T weight="medium">{[p.carrier, p.description].filter(Boolean).join(' – ') || 'Parcel'}</T>
                <T style={{ color: C.sub, fontSize: 12 }}>Show this code to security</T>
              </View>
              <T weight="semibold" style={{ fontSize: 22, letterSpacing: 3, color: '#0E7490' }}>
                {p.pickupCode}
              </T>
            </View>
          ))}
        {(notices.data || []).slice(0, 2).map((n) => (
          <View key={n.id} style={st.notice}>
            <Ionicons name="megaphone-outline" size={22} color="#7C3AED" />
            <View style={{ flex: 1 }}>
              <T style={{ color: '#7C3AED', fontSize: 12 }}>
                {n.sudden ? 'Happening now · ' : ''}
                {n.kindLabel}
              </T>
              <T weight="medium">{n.title}</T>
              <T style={{ color: C.sub, fontSize: 12 }}>
                {shortDate(n.startsAt)} {timeOf(n.startsAt)}
                {n.location ? ` · ${n.location}` : ''}
              </T>
            </View>
          </View>
        ))}

        <View style={st.grid}>
          {tiles.map((t, i) => (
            <Pressable key={t.label} onPress={() => router.push(t.href)} style={({ pressed }) => [st.tile, { backgroundColor: TILE_BG[TILES.indexOf(t) % TILE_BG.length] }, pressed && { opacity: 0.8 }]}>
              <IconBubble name={t.icon} color={t.color} size={64} />
              <T style={{ fontSize: 16 }}>{t.label}</T>
            </Pressable>
          ))}
          {!tiles.length && <T style={{ color: C.sub, padding: 8 }}>Nothing matches “{q}”. Try the Services tab.</T>}
        </View>
      </Body>
    </View>
  );
}

const st = StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bell: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 8, right: 10, width: 8, height: 8, borderRadius: 4, backgroundColor: C.orange },
  banner: { borderRadius: 16, padding: 18, minHeight: 120, flexDirection: 'row', alignItems: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  notice: { flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: '#F5F0FF', borderColor: '#E2D6FB', borderWidth: 1, borderRadius: 14, padding: 12 },
  tile: { width: '47%', flexGrow: 1, height: 132, borderRadius: 14, alignItems: 'center', justifyContent: 'center', gap: 10 },
});
