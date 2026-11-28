/// <reference types="node" />
import type { ExpoConfig, ConfigContext } from 'expo/config';
import { existsSync } from 'fs';

// Firebase config for Android push (both apps are registered in the same Firebase project, so one file serves both).
const googleServicesFile = existsSync('./google-services.json') ? './google-services.json' : undefined;

/**
 * One codebase, two apps. APP_VARIANT=security builds "Housive Security" (gate staff: phones and tablets, own
 * Android id and launcher name); anything else builds the resident app. The variant is read at runtime from
 * `extra.variant` (see src/lib/variant.ts).
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const security = process.env.APP_VARIANT === 'security';
  const android = { ...config.android, ...(googleServicesFile ? { googleServicesFile } : {}) };
  if (!security) return { ...(config as ExpoConfig), android, extra: { ...config.extra, variant: 'resident' } };
  return {
    ...(config as ExpoConfig),
    name: 'Housive Security',
    slug: config.slug!,
    scheme: 'housive-security',
    // Tablets at the gate are often used in landscape.
    orientation: 'default',
    description: 'Housive Security: gate desk, visitor approvals, vehicle search, complaints, alerts and SOS for society guards.',
    ios: { ...config.ios, bundleIdentifier: 'com.housive.security', supportsTablet: true },
    android: {
      ...android,
      package: 'com.housive.security',
      adaptiveIcon: { ...config.android?.adaptiveIcon, backgroundColor: '#E6EEFF' },
    },
    web: { ...config.web, name: 'Housive Security', shortName: 'Security' },
    extra: { ...config.extra, variant: 'security' },
  };
};
