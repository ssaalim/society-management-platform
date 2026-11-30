import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { api } from './api';
import { storage } from './storage';
import { IS_SECURITY_APP } from './variant';

const KEY = 'housive.pushToken';

/** What a notification asks the app to pop up (set by the server; see PushService on the backend). */
export type PopupKind = 'WALK_IN' | 'SOS' | 'PARCEL' | 'NOTICE';

// While the app is open the pop-up itself shows the message, so pop-up notifications skip the banner; their sound
// still plays (except notices, which are silent by design).
Notifications.setNotificationHandler({
  handleNotification: async (n) => {
    const popup = (n.request.content.data as any)?.popup as PopupKind | undefined;
    return { shouldShowBanner: !popup, shouldShowList: true, shouldPlaySound: popup !== 'NOTICE', shouldSetBadge: false };
  },
});

/** Allow / Deny buttons on a walk-in notification (they open the app, which records the answer). */
export const WALK_IN_ALLOW = 'allow';
export const WALK_IN_DENY = 'deny';
if (Platform.OS !== 'web') {
  Notifications.setNotificationCategoryAsync('walk_in', [
    { identifier: WALK_IN_ALLOW, buttonTitle: 'Allow', options: { opensAppToForeground: true } },
    { identifier: WALK_IN_DENY, buttonTitle: 'Deny', options: { opensAppToForeground: true, isDestructive: true } },
  ]).catch(() => undefined);
}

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
      // Someone at the gate for my flat, or a parcel: rings and vibrates.
      await Notifications.setNotificationChannelAsync('gate', {
        name: 'Visitors and parcels at the gate',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 400, 200, 400, 200, 400],
        sound: 'default',
      });
      // Visit and drive notices: pop up on screen without a sound or vibration.
      await Notifications.setNotificationChannelAsync('notice', {
        name: 'Society notices (silent pop-up)',
        importance: Notifications.AndroidImportance.HIGH,
        sound: null,
        enableVibrate: false,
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
