import Constants from 'expo-constants';

/** True in the "Housive Security" build (APP_VARIANT=security), false in the resident app. */
export const IS_SECURITY_APP = Constants.expoConfig?.extra?.variant === 'security';
export const APP_NAME = IS_SECURITY_APP ? 'Housive Security' : 'Housive';
