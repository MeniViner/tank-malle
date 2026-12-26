import { Capacitor, registerPlugin } from '@capacitor/core';
import { nativeBuild } from './platform';

export type StoreUpdate = 'available' | 'current' | 'unknown' | 'inProgress';
interface PlayStorePlugin {
  openListing(): Promise<void>;
  checkUpdate(): Promise<{ status: StoreUpdate }>;
}

// A new web payload can run on an older shell. No Play actions without the native bridge.
const store = nativeBuild && Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('PlayStore')
  ? registerPlugin<PlayStorePlugin>('PlayStore') : null;
export const canUsePlayStore = store !== null;

export async function checkStoreUpdate(): Promise<StoreUpdate> {
  try {
    const result = await store?.checkUpdate();
    if (result?.status === 'available' || result?.status === 'current' || result?.status === 'inProgress') {
      return result.status;
    }
  } catch {
    // Offline, unsupported and unrecognised versions are not proof this device is up to date.
  }
  return 'unknown';
}

export async function openPlayListing() {
  if (!store) return false;
  try {
    await store.openListing();
    return true;
  } catch {
    return false;
  }
}
