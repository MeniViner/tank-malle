import { expect, test } from 'vitest';
import type { Fillup } from './stats';
import { newTireAirPlan, readTireAirPlan, respondToTireAir, tireAirCount, tireAirDueOnFinish, tireAirKey, tireAirPrefix, VALID_TIRE_INTERVAL } from './tireAirReminder';

const fuel = (id: string, createdAt: number, fields: Partial<Fillup> = {}): Fillup => ({
  id, createdAt, date: 1, odometer: 1, liters: 1, pricePerLiter: 1, totalCost: 1, isFullTank: true, ...fields,
});

test('counts distinct confirmed fuel records newly stored after activation, excluding imports, EV and current record', () => {
  const plan = newTireAirPlan(2, 100, 'trigger');
  const records = [fuel('old',99), fuel('trigger',101), fuel('new',102), fuel('new',102), fuel('new2',103),
    fuel('pending',105), fuel('ev',110,{energyUnit:'kWh'}), fuel('import',111,{importBatchId:'batch'})];
  const count = tireAirCount(plan, records, new Set(['pending']));
  expect(count).toBe(2);
  expect(tireAirDueOnFinish(plan, count - 1)).toBe(false);
  expect(tireAirDueOnFinish(plan, count)).toBe(true);
});

test('repeat snooze is five minutes, never resets the count, defer requires another refuel, completion resets', () => {
  const plan = newTireAirPlan(3, 10, null);
  const choose = (p: typeof plan, choice: 'done' | 'snooze' | 'next', now: number) => respondToTireAir(p, choice, { now, count: 3, currentId: 'latest' });
  const once = choose(plan, 'snooze', 1000);
  expect(once).toEqual({ ...plan, snoozedUntil: 301000 });
  expect(tireAirDueOnFinish(once, 10)).toBe(false);
  const twice = choose(once, 'snooze', 301000);
  expect(twice.snoozedUntil).toBe(601000);
  const next = choose(twice, 'next', 601000);
  expect(tireAirDueOnFinish(next, 3)).toBe(false);
  expect(tireAirDueOnFinish(next, 4)).toBe(true);
  expect(choose(next, 'done', 700000)).toEqual(newTireAirPlan(3, 700000, 'latest'));
});

test('local storage is account and vehicle scoped; rejects corrupt plans and non-integer intervals', () => {
  expect(tireAirKey('a.b','c')).not.toBe(tireAirKey('a','b.c'));
  expect(tireAirKey('a.b','c')).not.toContain(tireAirPrefix('a'));
  expect(readTireAirPlan(JSON.stringify(newTireAirPlan(3, 10, null)))).toEqual(newTireAirPlan(3, 10, null));
  for (const value of [null,'null','{}','garbled']) expect(readTireAirPlan(value)).toBeNull();
  for (const value of [0, -3, NaN, 2.1, 1000]) expect(VALID_TIRE_INTERVAL(value)).toBe(false);
  expect(VALID_TIRE_INTERVAL(1)).toBe(true);
});
