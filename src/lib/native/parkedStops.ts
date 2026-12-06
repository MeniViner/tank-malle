import { Capacitor, registerPlugin } from '@capacitor/core';
import type { Station } from '../types';
export interface ParkedStop {
  id: string;
  at: number;
  kind: 'fillup' | 'expense' | 'issue';
  station?: Station;
  point?: {lat: number; lng: number};
  includePoint?: boolean;
}
export function stopLocationNote(stop?: ParkedStop): string {
  if (stop?.station?.name) return stop.station.name;
  const point = stop?.point;
  if (!stop?.includePoint || !point || !Number.isFinite(point.lat) || Math.abs(point.lat) > 90 ||
      !Number.isFinite(point.lng) || Math.abs(point.lng) > 180) return '';
  return 'מיקום העצירה: ' + point.lat.toFixed(4) + ', ' + point.lng.toFixed(4);
}
const car = registerPlugin<{
  stops(args:{scope:string}):Promise<{items:unknown}>;
  finishStop(args:{scope:string;id:string}):Promise<void>;
}>('CarDashboard');
export const carStopsAvailable = () => Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('CarDashboard');
export const stopId = (id:unknown):id is string => typeof id === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
function object(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
function position(value: Record<string, unknown> | null) {
  const lat = value?.lat, lng = value?.lng;
  return typeof lat === 'number' && Math.abs(lat) <= 90 && typeof lng === 'number' && Math.abs(lng) <= 180 ? { lat, lng } : undefined;
}
function shortText(value: unknown, max: number) {
  return typeof value === 'string' && value.trim() && value.length <= max ? value.trim() : undefined;
}

/** Native storage and restored history state both cross a serialization boundary. */
export function decodeParkedStop(value: unknown, now: number): ParkedStop | undefined {
  const row = object(value);
  if (!row || !stopId(row.id) || typeof row.at !== 'number' || !Number.isSafeInteger(row.at) || row.at <= 0 || row.at > now
    || (row.kind !== 'fillup' && row.kind !== 'expense' && row.kind !== 'issue')) return undefined;
  const station = object(row.station), name = shortText(station?.name, 240);
  const stationId = shortText(station?.stationId, 128);
  const point = row.kind !== 'fillup' && !name ? position(object(row.point)) : undefined;
  return { id: row.id, at: row.at, kind: row.kind,
    ...(name ? { station: { name, ...(stationId ? { stationId } : {}), ...position(station) } } : {}), ...(point ? {point} : {}) };
}

export async function parkedStops(scope:string) {
  if (!carStopsAvailable() || !scope) return [];
  const {items} = await car.stops({scope});
  if (!Array.isArray(items)) return [];
  const now = Date.now();
  return items.map(item => decodeParkedStop(item, now)).filter((item): item is ParkedStop => !!item);
}
export async function finishStop(scope:string,id:string) {
  if (!carStopsAvailable()) return;
  await car.finishStop({scope,id});
  window.dispatchEvent(new Event('parked-stops-changed'));
}

/** Suggest only the next matching odometer. A full reading always remains editable and explicitly accepted. */
export function odometerSuffix(previous:number|null,next:number|null,suffix:string) {
  if (previous === null || !Number.isSafeInteger(previous) || previous < 0 || !/^\d{3}$/.test(suffix)) return null;
  const same = Math.floor(previous/1000)*1000+Number(suffix);
  const candidate = same < previous ? same+1000 : same;
  return candidate<=9_999_999 && (next===null || candidate<=next) ? candidate : null;
}
