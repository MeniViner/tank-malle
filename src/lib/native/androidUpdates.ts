import { trackUsage } from '../monitoring/usage';
import { Capacitor } from '@capacitor/core';
import { LiveUpdate } from '@capawesome/capacitor-live-update';

const base = 'https://raw.githubusercontent.com/MeniViner/tank-malle/mobile-updates';
const bytes = (value: string) => Uint8Array.from(atob(value), ch => ch.charCodeAt(0));

export async function verifyOtaManifest(envelope: { payload: string; signature: string }, pem: string, runtime: string, after: number) {
  if (typeof envelope.payload !== 'string' || envelope.payload.length > 4096 || typeof envelope.signature !== 'string') throw new Error('Invalid OTA envelope');
  const key = await crypto.subtle.importKey('spki', bytes(pem.replace(/-----[^-]+-----|\s/g, '')),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!await crypto.subtle.verify(key.algorithm, key, bytes(envelope.signature), new TextEncoder().encode(envelope.payload))) throw new Error('Invalid OTA signature');
  const m = JSON.parse(envelope.payload);
  if (!m || typeof m !== 'object' || typeof m.runtime !== 'string' || !Number.isSafeInteger(m.time) ||
      !/^[a-f0-9]{40}$/.test(m.commit) || !/^[a-f0-9]{64}$/.test(m.checksum) || typeof m.signature !== 'string') throw new Error('Invalid OTA metadata');
  if (m.runtime !== runtime || m.time <= after) return null;
  return m as { commit: string; time: number; checksum: string; signature: string };
}

let started = false;
export async function startAndroidUpdates() {
  const runtime = import.meta.env.VITE_OTA_RUNTIME, pem = import.meta.env.VITE_OTA_PUBLIC_KEY;
  if (started || Capacitor.getPlatform() !== 'android' || !runtime || !pem) return;
  started = true;
  try {
    const boot = await LiveUpdate.ready();
    if (boot.rollback) trackUsage('ota_rolled_back');
    if (boot.currentBundleId) trackUsage('ota_bundle_open');
    const channel = import.meta.env.MODE === 'native-personal' ? 'personal' : 'qa';
    const directory = `${base}/${channel}/${runtime}`;
    const response = await fetch(directory + '/latest.json', { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(8000) });
    if (response.status === 404) { trackUsage('ota_channel_missing'); return; }
    if (!response.ok) throw new Error('OTA channel unavailable');
    const storageKey = 'tm.ota.staged.' + runtime;
    const after = Math.max(Number(import.meta.env.VITE_OTA_BASE_TIME), Number(localStorage.getItem(storageKey) || 0));
    const manifest = await verifyOtaManifest(await response.json(), pem, runtime, after);
    if (!manifest || (await LiveUpdate.getBlockedBundles()).bundleIds.includes(manifest.commit)) return;
    if (!(await LiveUpdate.getDownloadedBundles()).bundleIds.includes(manifest.commit)) {
      await LiveUpdate.downloadBundle({ bundleId: manifest.commit, url: directory + '/' + manifest.commit + '.zip',
        checksum: manifest.checksum, signature: manifest.signature });
    }
    await LiveUpdate.setNextBundle({ bundleId: manifest.commit });
    trackUsage('ota_staged');
    localStorage.setItem(storageKey, String(manifest.time));
  } catch {
    if (navigator.onLine !== false) trackUsage('ota_failed');
    // Offline, invalid signatures and interrupted downloads leave the installed bundle usable.
  }
}
