import { Capacitor, registerPlugin } from '@capacitor/core';
import type { Station } from '../types';
export interface ParkedStop { id:string; at:number; kind:'fillup'|'expense'|'issue'; station?:Station }
const car = registerPlugin<{
  stops(args:{scope:string}):Promise<{items:ParkedStop[]}>;
  finishStop(args:{scope:string;id:string}):Promise<void>;
}>('CarDashboard');
export const carStopsAvailable = () => Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('CarDashboard');
export const stopId = (id:unknown):id is string => typeof id === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
export async function parkedStops(scope:string) {
  if (!carStopsAvailable() || !scope) return [];
  const {items} = await car.stops({scope});
  return items.filter(s=>stopId(s.id) && Number.isSafeInteger(s.at) && s.at>0 && ['fillup','expense','issue'].includes(s.kind));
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
