import { Stack } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { FlatsProvider } from '@/lib/flats';
import { GatePopups } from '@/components/gate-popups';

/**
 * Everything a signed-in resident sees: the tabs, with detail screens pushed over them. Keyed by society, so switching
 * society rebuilds every screen (and the flat list) and nothing loaded for the previous society stays on screen.
 */
export default function AppLayout() {
  const { society } = useAuth();
  const key = society?.societyId || 'none';
  return (
    <FlatsProvider key={key}>
      <Stack key={key} screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#fff' } }} />
      <GatePopups />
    </FlatsProvider>
  );
}
