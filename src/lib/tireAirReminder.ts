import type { Fillup } from './stats';

export const TIRE_AIR_SNOOZE_MS = 5 * 60_000;
export const TIRE_AIR_PRESETS = [2, 3, 5] as const;
export const VALID_TIRE_INTERVAL = (n: number) => Number.isSafeInteger(n) && n >= 1 && n <= 999;
export type TireAirPlan = { interval: number; since: number; ignoreId: string | null; nextCount: number; snoozedUntil: number | null };
export const tireAirPrefix = (uid: string) => `tm.tire-air.v1.${encodeURIComponent(uid).replaceAll('.', '%2E')}.`;
export const tireAirKey = (uid: string, vehicleId: string) => tireAirPrefix(uid) + encodeURIComponent(vehicleId).replaceAll('.', '%2E');

export function readTireAirPlan(value: string | null): TireAirPlan | null {
  if (!value) return null;
  try {
    const p: Partial<TireAirPlan> = JSON.parse(value);
    if (typeof p.interval !== 'number' || !VALID_TIRE_INTERVAL(p.interval) || !Number.isSafeInteger(p.since) || p.since! < 0
      || !Number.isSafeInteger(p.nextCount) || p.nextCount! < 1 || (p.ignoreId !== null && typeof p.ignoreId !== 'string')
      || (p.snoozedUntil !== null && (!Number.isSafeInteger(p.snoozedUntil) || p.snoozedUntil! < p.since!))) return null;
    return p as TireAirPlan;
  } catch { return null; }
}
export function newTireAirPlan(interval: number, now: number, ignoreId: string | null): TireAirPlan {
  return { interval, since: now, ignoreId, nextCount: interval, snoozedUntil: null };
}
export function tireAirCountsRefuel(plan: TireAirPlan, fillup: Readonly<Fillup>, pendingIds: ReadonlySet<string>): boolean {
  return fillup.id !== plan.ignoreId && fillup.energyUnit !== 'kWh' && !fillup.importSource && !fillup.importBatchId
    && !pendingIds.has(fillup.id) && typeof fillup.createdAt === 'number' && fillup.createdAt > plan.since;
}
export function tireAirCount(plan: TireAirPlan, fillups: readonly Fillup[], pendingIds: ReadonlySet<string>): number {
  return new Set(fillups.filter(fillup => tireAirCountsRefuel(plan, fillup, pendingIds)).map(fillup => fillup.id)).size;
}
export function tireAirDueOnFinish(plan: TireAirPlan, count: number): boolean {
  return plan.snoozedUntil === null && count >= plan.nextCount;
}
export function respondToTireAir(plan: TireAirPlan, choice: 'done' | 'snooze' | 'next', {now, count, currentId}: {
  now: number; count: number; currentId: string | null;
}): TireAirPlan {
  if (choice === 'done') return newTireAirPlan(plan.interval, now, currentId);
  if (choice === 'snooze') return { ...plan, snoozedUntil: now + TIRE_AIR_SNOOZE_MS };
  return { ...plan, nextCount: count + 1, snoozedUntil: null };
}
