import { describe, expect, it } from 'vitest';
import { carReminderDays } from './carReminders';
import { EMPTY_CARE, type MaintenancePlan } from '../maintenance/model';
import type { PushDigestInput } from '../push/digest';
import { notificationId, type NotificationState } from '../vehicle/model';

const now = new Date('2026-11-11T12:00:00').getTime();
const at = now - 3_600_000;
const input: PushDigestInput = {
  vehicle: { id: 'v', docs: { test: { due: '2026-11-16' } } }, care: EMPTY_CARE, fillups: [], observations: [], states: [],
  settings: {}, today: '2026-11-11', nameVehicle: false,
};
const plan: MaintenancePlan = { id: 'oil', schemaVersion: 1, version: 1, title: 'שמן מנוע', job: 'periodic',
  dueDay: null, dueOdometer: 180010, intervalMonths: null, intervalKm: null, basis: 'manual', source: 'owner', notes: '', active: true };
const kmInput: PushDigestInput = { ...input, vehicle: {id: 'v'}, care: {...EMPTY_CARE, maintenancePlans: [plan]},
  fillups: [{id: 'pump', date: at, odometer: 180000}] };
const trips = [0,1,2,3].map(i => ({start: at + i*60_000, end: at + (i+1)*60_000, km: 3}));

describe('Android Auto reminder calendar', () => {
  it('computes each calendar day even when the WebView goes to sleep', () => {
    const days = carReminderDays(input, [], now);
    expect(Object.keys(days)).toHaveLength(7);
    expect(days['2026-11-15'][0].title).toContain('מחר');
    expect(days['2026-11-16'][0].title).toContain('היום');
    expect(days['2026-11-18']).toBeUndefined();
  });
  it('acknowledges an inferred odometer only when captured distance changes the maintenance stage', () => {
    expect(carReminderDays(kmInput, [], now)[input.today][0].body).toBe('הטיפול מתקרב');
    expect(carReminderDays(kmInput, trips, now)[input.today][0].body).toMatch(/הגיע מועד הטיפול.*GPS/);
    const newReading = {...kmInput, fillups: [...kmInput.fillups, {id:'next', date:now-100, odometer:180012}]};
    expect(carReminderDays(newReading, trips, now)[input.today][0].body).toBe('הגיע מועד הטיפול');
    expect(kmInput.observations).toEqual([]);
  });
  it('keeps a disabled reminder and a snoozed occurrence out of the phone notification', () => {
    expect(carReminderDays({...input, settings:{reminderNotifications:false}}, [], now)).toEqual({});
    const key = carReminderDays(kmInput, trips, now)[input.today][0].occurrence;
    const state: NotificationState = {id:notificationId(key), schemaVersion:1, version:1, occurrence:key,
      read:false, archived:false, snoozeUntilDay:'2026-11-13'};
    const days = carReminderDays({...kmInput, states:[state]}, trips, now);
    expect(days[input.today]).toEqual([]);
    expect(days['2026-11-13']).toHaveLength(1);
  });
});

it('freezes odometer evidence at publication while future calendar deadlines keep progressing', () => {
  const tomorrow = '2026-11-12';
  const future: PushDigestInput = {...kmInput,
    fillups:[...kmInput.fillups,{id:'future-pump',date:now+10000,odometer:200000}],
    observations:[{id:'future-observation',observedAt:now+20000,odometer:210000}],
    care:{...kmInput.care,odometerReadings:[{id:'garage',schemaVersion:1,version:1,day:tomorrow,odometer:220000,notes:''}],
      serviceEvents:[{id:'appointment',schemaVersion:1,version:1,day:tomorrow,title:'טיפול',jobs:['oil'],odometer:230000,costAgorot:null,
        garage:'',notes:'',completedPlanIds:['oil']}]},
    vehicle:{id:'v',docs:{test:{due:tomorrow}}}};
  const days=carReminderDays(future,[],now);
  for (const rows of Object.values(days)) {
    const oil=rows.find(row=>row.category==='maintenance');
    expect(oil?.body).toBe('הטיפול מתקרב');
    expect(oil?.occurrence).toContain('initial');
  }
  expect(days[tomorrow].find(row=>row.category==='inspection')?.title).toContain('היום');
});
