import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { api } from './api';
import { storage } from './storage';
import { IS_SECURITY_APP } from './variant';

const KEY = 'housive.pushToken';

// Show notifications while the app is open too (a visitor at the gate, an SOS).
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

/**
 * Asks for permission (once), sets up the Android channels and tells the server this phone's push token. Does
 * nothing on the web build or a simulator. Android also needs Firebase (FCM) credentials in EAS for real pushes.
 */
export async function registerForPush(): Promise<void> {
  if (Platform.OS === 'web' || !Device.isDevice) return;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', { name: 'General', importance: Notifications.AndroidImportance.DEFAULT });
      await Notifications.setNotificationChannelAsync('urgent', {
        name: 'SOS and urgent alerts',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 500, 250, 500],
        sound: 'default',
        bypassDnd: true,
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    const token = (await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;
    await api('/push/register', { method: 'POST', body: { token, platform: Platform.OS, app: IS_SECURITY_APP ? 'security' : 'resident' } });
    await storage.set(KEY, token);
  } catch {
    // No push on this phone (no permission, or push not set up for this build): in-app notifications still work.
  }
}

/** Signing out: stop sending that user's notifications to this phone. */
export async function unregisterPush(): Promise<void> {
  try {
    const token = await storage.get(KEY);
    if (!token) return;
    await api('/push/register', { method: 'DELETE', body: { token } });
    await storage.remove(KEY);
  } catch {
    /* signed out anyway */
  }
}
