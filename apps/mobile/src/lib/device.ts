import { storage } from './storage';

/** A gate device paired by the office (Housive Security app). Only the token's hash is kept on the server. */
export interface PairedDevice {
  token: string;
  deviceName: string;
  societyName: string;
}

const KEY = 'housive.gateDevice';

export async function getPairedDevice(): Promise<PairedDevice | null> {
  try {
    const raw = await storage.get(KEY);
    return raw ? (JSON.parse(raw) as PairedDevice) : null;
  } catch {
    return null;
  }
}

export async function savePairedDevice(d: PairedDevice) {
  await storage.set(KEY, JSON.stringify(d));
}

export async function forgetPairedDevice() {
  await storage.remove(KEY);
}
