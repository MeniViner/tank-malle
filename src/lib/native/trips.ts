import { Capacitor, registerPlugin } from '@capacitor/core';
import { useSyncExternalStore } from 'react';
import type { TripDistance } from '../tank/tripEvidence';
import { nativeBuild } from './platform';

type Status = 'off' | 'waiting' | 'recording' | 'no_gps';
interface Snapshot { status: Status; trips: TripDistance[]; capturedAt: number }
interface Plugin {
  bind(args: {owner: string; vehicle: string}): Promise<void>;
  start(args: {scope: string}): Promise<void>;
  stop(args: {scope: string}): Promise<void>;
  clear(args: {scope: string}): Promise<void>;
  read(args: {scope: string}): Promise<Omit<Snapshot,'capturedAt'>>;
}
const plugin = registerPlugin<Plugin>('TankTrips');
export const canCaptureTrips = () => nativeBuild && Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('TankTrips');
export const canOfferCarEntryReminder = () => canCaptureTrips() && Capacitor.isPluginAvailable('CarDashboard');
const empty: Snapshot = { status: 'off', trips: [], capturedAt: 0 };
let current = '', snapshot = empty;
let generation = 0;
let queue = Promise.resolve();
const listeners = new Set<() => void>();
function publish(next: Snapshot) { snapshot = next; listeners.forEach(fn => fn()); }
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export function useTripSnapshot(scope: string) {
  return useSyncExternalStore(subscribe, () => scope && scope === current ? snapshot : empty);
}
function serialize<T>(fn: () => Promise<T>) {
  const next = queue.then(fn);
  queue = next.then(() => {}, () => {});
  return next;
}
export function bindTrips(owner: string, vehicle: string) {
  const scope = owner && vehicle ? owner + '/' + vehicle : '';
  const binding = ++generation;
  current = scope;
  publish(empty);
  return serialize(async () => {
    await plugin.bind({owner, vehicle});
    if (scope && binding === generation) await refresh(scope, binding);
  });
}
async function refresh(scope: string, binding = generation) {
  if (!scope || scope !== current || binding !== generation) return;
  const result = await plugin.read({scope});
  if (binding === generation && scope === current) publish({...result, capturedAt: Date.now()});
}
export function refreshTrips() { const scope = current; return serialize(() => refresh(scope)); }
export async function controlTrips(scope: string, action: 'start' | 'stop' | 'clear') {
  const binding = generation;
  if (!scope || scope !== current) throw new Error('בחירת הרכב השתנתה.');
  if (action === 'start') {
    const {Geolocation} = await import('@capacitor/geolocation');
    if ((await Geolocation.requestPermissions({permissions:['location']})).location !== 'granted')
      throw new Error('כדי למדוד מרחק יש לאפשר מיקום מדויק בהגדרות המכשיר.');
  }
  return serialize(async () => {
    if (binding !== generation || scope !== current) throw new Error('בחירת הרכב השתנתה.');
    await plugin[action]({scope});
    await refresh(scope);
    // The foreground service lifecycle runs separately from the Capacitor call.
    window.setTimeout(() => { void refreshTrips().catch(() => {}); }, 500);
  });
}
