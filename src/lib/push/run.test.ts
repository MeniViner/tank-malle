import { describe, expect, it, vi } from 'vitest';
import { nativePushPayload, webPushPayload } from './payload';
import { notificationId } from '../vehicle/model';
import { runPush, type PushMessage, type PushStore, type RegisteredPushDevice, type RawDoc, type SendResult } from './run';

const plan = (id: string, dueDay: string): RawDoc => ({ id, schemaVersion: 1, version: 1, title: `טיפול ${id}`, job: 'periodic', dueDay, dueOdometer: null,
  intervalMonths: null, intervalKm: null, basis: 'manual', source: 'owner', notes: '', active: true });

function fakeStore(over: { plans?: RawDoc[]; vehicles?: RawDoc[]; profile?: Record<string, unknown> | null; devices?: string[]; states?: RawDoc[]; fillups?: RawDoc[]; observations?: RawDoc[]; users?: string[]; broken?: string; plansByVehicle?: Record<string, RawDoc[]>; createdAt?: Record<string, number> } = {}) {
  const sent = new Map<string, string>(), removed: string[] = [], reads: string[] = [];
  const subs: RegisteredPushDevice[] = (over.users ?? ['alice']).flatMap(uid => (over.devices ?? ['d1']).map(id => ({ uid, id, endpoint: `https://push/${id}`, p256dh: 'k', auth: 'a', createdAt: over.createdAt?.[id] ?? null })));
  const store: PushStore = {
    monthlyActivity: async () => false,
    subscriptions: async () => subs.filter(s => !removed.includes(s.id)),
    profile: async uid => { if (uid === over.broken) throw new Error('quota'); return over.profile === undefined ? { settings: {} } : over.profile; },
    vehicles: async () => over.vehicles ?? [{ id: 'v1', nickname: 'המשפחתית', archived: false }],
    collection: async (_uid, vehicleId, name) => { reads.push(name); if (name === 'maintenancePlans' && over.plansByVehicle) return over.plansByVehicle[vehicleId] ?? [];
      return vehicleId !== 'v1' ? [] : name === 'maintenancePlans' ? over.plans ?? [plan('a', '2026-11-12')]
      : name === 'notificationStates' ? over.states ?? [] : []; },
    latest: async (_uid, _vehicleId, name, field, limit, keep) => { reads.push(`latest ${name}`);
      const all = (name === 'fillups' ? over.fillups : name === 'observations' ? over.observations : null) ?? [];
      return [...all].sort((a, b) => Number(b[field]) - Number(a[field])).filter(keep).slice(0, limit); },
    sentIds: async (uid, ids) => new Set(ids.filter(id => sent.has(`${uid}/${id}`))),
    markSent: async (uid, items) => { for (const item of items) sent.set(`${uid}/${item.id}`, item.occurrence); },
    removeSubscription: async (_uid, id) => { removed.push(id); },
  };
  return { store, sent, removed, reads };
}
const sender = (results: Record<string, SendResult> | ((device: string, message: PushMessage) => SendResult) = {}) => {
  const calls: { device: string; message: PushMessage }[] = [];
  return { calls, send: async (device: RegisteredPushDevice, message: PushMessage) => { calls.push({ device: device.id, message });
    return typeof results === 'function' ? results(device.id, message) : results[device.id] ?? 'sent'; } };
};
const at = { today: '2026-11-11', now: 1 };

describe('runPush', () => {
  it('delivers the closed month once per eligible vehicle through the Android summary channel', async () => {
    const { store, sent } = fakeStore({ vehicles: [{ id: 'first', nickname: 'private-name' }, { id: 'empty' }, { id: 'archived', archived: true }],
      profile: { settings: { reminderNotifications: false, priceNotifications: false } } });
    const [web] = await store.subscriptions();
    store.subscriptions = vi.fn(async () => [web, { uid: 'alice', id: 'phone', token: 'fixture', transport: 'fcm' as const }]);
    store.monthlyActivity = vi.fn(async (_uid, car, month) => car === 'first' && month === '2026-11');
    const options = { today: '2026-12-01', now: 1, monthly: true };
    const s = sender();
    expect((await runPush(store, s.send, { ...options, today: '2026-12-08' })).devices).toBe(0);
    expect(store.subscriptions).not.toHaveBeenCalled();
    expect(await runPush(store, s.send, { ...options, dryRun: true })).toMatchObject({ devices: 1, messages: 1 });
    expect(sent.size).toBe(0);
    await runPush(store, s.send, options);
    await runPush(store, s.send, { ...options, today: '2026-12-06' });
    expect(s.calls).toHaveLength(1);
    const [{ device, message }] = s.calls;
    expect(device).toBe('phone');
    expect(nativePushPayload('alice', message)).toMatchObject({ category: 'summary', title: 'כמה עלה לך הרכב בנובמבר?',
      route: '/open?vehicle=first&to=%2Fstats%3Ftab%3Dspend%26month%3D2026-11' });
    expect(message.title + message.body).not.toMatch(/private-name|₪/);
    expect([...sent.values()]).toEqual(['first:month:2026-11']);
  });
  it('sends a price once per account with a petrol car, independently of reminders', async () => {
    const priceNotice = { effectiveFrom: 2000, pricePerLiter: 7.61, retrievedAt: 1, sourceUrl: '', publishedOn: null, via: 'direct' as const,
      change: { effectiveFrom: 2000, price: 7.61, previousPrice: 7.85, delta: -.24, sourceUrl: null } };
    const options = { ...at, priceNotice };
    const vehicles = [{ id: 'v1', fuelType: '95' }, { id: 'v2', fuelType: '95' }];
    const { store, reads } = fakeStore({ vehicles, profile: { settings: { reminderNotifications: false } } });
    const s = sender();
    await runPush(store, s.send, options);
    await runPush(store, s.send, options);
    expect(s.calls).toHaveLength(1);
    const message = s.calls[0].message;
    expect(message.category).toBe('price');
    expect(message.title).toContain('יוזל');
    expect(webPushPayload(message)).toMatchObject({ title: message.title, body: message.body, categoryTitle: 'מחירי דלק' });
    expect(nativePushPayload('alice', message)).toMatchObject({
      category: 'price', title: message.title, body: message.body, priceTitle: message.title, priceBody: message.body,
    });
    expect(reads).toEqual([]);
    for (const other of [fakeStore({ vehicles, profile: { settings: { priceNotifications: false } } }), fakeStore({ vehicles: [{ id: 'ev', fuelType: 'electric' }] })])
      expect((await runPush(other.store, s.send, options)).messages).toBe(0);
    expect((await runPush(fakeStore({ vehicles }).store, s.send, { ...options, now: 2000 })).messages).toBe(0);
  });
  it('sends a due reminder once to every device, then never again', async () => {
    const { store, sent } = fakeStore({ devices: ['d1', 'd2'] }), s = sender();
    expect(await runPush(store, s.send, at)).toMatchObject({ users: 1, devices: 2, messages: 2, occurrences: 1 });
    expect(s.calls.map(c => c.device)).toEqual(['d1', 'd2']);
    expect(s.calls[0].message).toMatchObject({ title: 'טיפול a', body: 'הטיפול מתקרב', url: '/open?vehicle=v1&to=%2Fvehicle%2Freminders%2Fa' });
    expect(sent.size).toBe(1);
    const again = sender();
    expect(await runPush(store, again.send, at)).toMatchObject({ messages: 0 });
    expect(again.calls).toHaveLength(0);
  });
  it('more than three new items become one summary that opens that vehicle\'s list', async () => {
    const { store, sent } = fakeStore({ plans: ['a', 'b', 'c', 'd'].map(id => plan(id, '2026-11-12')) }), s = sender();
    await runPush(store, s.send, at);
    expect(s.calls).toHaveLength(1);
    expect(s.calls[0].message).toMatchObject({ category: 'summary', title: '4 התראות חדשות', url: '/open?vehicle=v1&to=%2Fnotifications', tag: 'digest:v1' });
    expect(sent.size).toBe(4);
  });
  it('with two cars, each summary names its car and opens its list; a car with one item gets it on its own', async () => {
    const { store, sent } = fakeStore({
      vehicles: [{ id: 'v1', nickname: 'המשפחתית' }, { id: 'v2', nickname: 'הקטנה' }, { id: 'v3', nickname: 'הטנדר' }],
      plansByVehicle: { v1: [plan('a', '2026-11-12')], v2: ['b', 'c', 'd'].map(id => plan(id, '2026-11-12')), v3: [] },
    }), s = sender();
    await runPush(store, s.send, at);
    expect(s.calls.map(c => c.message)).toEqual([
      expect.objectContaining({ title: 'טיפול a', body: 'המשפחתית · הטיפול מתקרב' }),
      expect.objectContaining({ title: '3 התראות חדשות · הקטנה', body: 'טיפול b · טיפול c · טיפול d', url: '/open?vehicle=v2&to=%2Fnotifications', tag: 'digest:v2' }),
    ]);
    expect(sent.size).toBe(4);
  });
  it('a reminder pushed as approaching is pushed again on the day it is due, even if read in the app', async () => {
    const occurrence = 'reminder:a:2026-11-12:-:initial';
    const { store, sent } = fakeStore({ states: [{ id: notificationId(occurrence), schemaVersion: 1, version: 1, occurrence, read: true, archived: false, snoozeUntilDay: null }] });
    const early = sender();
    await runPush(store, early.send, at);
    expect(early.calls).toHaveLength(0); // read while approaching: no push
    const due = sender();
    await runPush(store, due.send, { today: '2026-11-12', now: 2 });
    expect(due.calls.map(c => c.message)).toEqual([expect.objectContaining({ body: 'הגיע מועד הטיפול', urgent: true })]);
    const again = sender();
    await runPush(store, again.send, { today: '2026-11-13', now: 3 });
    expect(again.calls).toHaveLength(0);
    expect(sent.size).toBe(1);
  });
  it('approaching then due: two pushes, one per stage', async () => {
    const { store } = fakeStore(), s = sender();
    await runPush(store, s.send, at);
    await runPush(store, s.send, { today: '2026-11-12', now: 2 });
    expect(s.calls.map(c => c.message.body)).toEqual(['הטיפול מתקרב', 'הגיע מועד הטיפול']);
  });
  it('serves only the newest devices of an account', async () => {
    const devices = Array.from({ length: 14 }, (_, i) => `d${i}`);
    const { store } = fakeStore({ devices, createdAt: Object.fromEntries(devices.map((id, i) => [id, i])) }), s = sender();
    expect(await runPush(store, s.send, at)).toMatchObject({ devices: 10 });
    expect(s.calls.map(c => c.device)).toEqual(devices.slice(4).reverse());
  });
  it('removes an expired device and keeps the occurrence unsent when no device accepted it', async () => {
    const { store, sent, removed } = fakeStore({ devices: ['gone', 'flaky'] });
    const report = await runPush(store, sender({ gone: 'gone', flaky: 'failed' }).send, at);
    expect(report).toMatchObject({ removed: 1, failed: 1, occurrences: 0 });
    expect(removed).toEqual(['gone']);
    expect(sent.size).toBe(0);
  });
  it('skips accounts being deleted, archived vehicles, and what the user archived in the app', async () => {
    const s = sender();
    await runPush(fakeStore({ profile: { deletionPending: true } }).store, s.send, at);
    await runPush(fakeStore({ vehicles: [{ id: 'v1', archived: true }] }).store, s.send, at);
    const occurrence = `reminder:a:2026-11-12:-:initial`;
    await runPush(fakeStore({ states: [{ id: notificationId(occurrence), schemaVersion: 1, version: 1, occurrence, read: false, archived: true, snoozeUntilDay: null }] }).store, s.send, at);
    expect(s.calls).toHaveLength(0);
  });
  it('a dry run counts without sending or recording', async () => {
    const { store, sent } = fakeStore(), s = sender();
    expect(await runPush(store, s.send, { ...at, dryRun: true })).toMatchObject({ messages: 1, occurrences: 1 });
    expect(s.calls).toHaveLength(0);
    expect(sent.size).toBe(0);
  });
  it('records only the notifications a device accepted; one that failed everywhere is sent again next run', async () => {
    const { store, sent } = fakeStore({ plans: [plan('a', '2026-11-12'), plan('b', '2026-11-12')] });
    const first = await runPush(store, sender((_device, message) => message.title === 'טיפול b' ? 'failed' : 'sent').send, at);
    expect(first).toMatchObject({ messages: 1, failed: 1, occurrences: 1 });
    expect(sent.size).toBe(1);
    const retry = sender();
    expect(await runPush(store, retry.send, at)).toMatchObject({ messages: 1, occurrences: 1 });
    expect(retry.calls.map(c => c.message.title)).toEqual(['טיפול b']);
    expect(sent.size).toBe(2);
  });
  it('a notification one device refused counts as sent when another device took it', async () => {
    const { store, sent } = fakeStore({ devices: ['d1', 'd2'], plans: [plan('a', '2026-11-12'), plan('b', '2026-11-12')] });
    await runPush(store, sender((device, message) => device === 'd1' && message.title === 'טיפול b' ? 'failed' : 'sent').send, at);
    expect(sent.size).toBe(2);
  });
  it('two vehicles with the same test date each get their own notification, opened on their own vehicle', async () => {
    const docs = { test: { due: '2026-11-20' } };
    const { store, sent } = fakeStore({ plans: [], vehicles: [{ id: 'v1', nickname: 'המשפחתית', docs }, { id: 'v2', nickname: 'השנייה', docs }] }), s = sender();
    expect(await runPush(store, s.send, at)).toMatchObject({ messages: 2, occurrences: 2 });
    expect(s.calls.map(c => c.message.body.split(' · ')[0])).toEqual(['המשפחתית', 'השנייה']);
    expect(s.calls.map(c => c.message.url)).toEqual(['/open?vehicle=v1&to=%2Fvehicle%3Fdoc%3Dtest%26vehicle%3Dv1', '/open?vehicle=v2&to=%2Fvehicle%3Fdoc%3Dtest%26vehicle%3Dv2']);
    expect(new Set(s.calls.map(c => c.message.tag)).size).toBe(2);
    expect(sent.size).toBe(2);
    const again = sender();
    await runPush(store, again.send, at);
    expect(again.calls).toHaveLength(0);
  });
  it('an account whose data cannot be read does not stop the accounts after it', async () => {
    const { store, sent } = fakeStore({ users: ['alice', 'bob', 'carol'], broken: 'bob' }), s = sender(), warnings: string[] = [];
    const report = await runPush(store, s.send, { ...at, warn: message => warnings.push(message) });
    expect(report).toMatchObject({ users: 2, messages: 2, occurrences: 2, errors: 1 });
    expect([...sent.keys()].map(key => key.split('/')[0])).toEqual(['alice', 'carol']);
    expect(warnings).toEqual(['push run failed for one account: quota']);
  });
  it('what a device accepted is recorded even when a later step throws, so it is not pushed twice', async () => {
    const { store, sent } = fakeStore({ devices: ['d1', 'd2'] });
    const report = await runPush(store, async device => { if (device.id === 'd2') throw new Error('socket'); return 'sent'; }, at);
    expect(report).toMatchObject({ messages: 1, occurrences: 1, errors: 1 });
    expect(sent.size).toBe(1);
  });
  it('reads only what the answer needs', async () => {
    const quiet = fakeStore({ plans: [] });
    await runPush(quiet.store, sender().send, at);
    expect(quiet.reads).toEqual(['maintenancePlans']);
    const active = fakeStore();
    await runPush(active.store, sender().send, at);
    expect(active.reads).toEqual(['maintenancePlans', 'serviceEvents', 'odometerReadings', 'latest fillups', 'latest observations', 'notificationStates']);
    const off = fakeStore({ profile: { settings: { reminderNotifications: false } } });
    await runPush(off.store, sender().send, at);
    expect(off.reads).toEqual([]);
  });
  it('a reminder by km is judged by the newest fill-up, and vehicles being deleted are skipped', async () => {
    const byKm = { ...plan('km', '2026-11-12'), dueDay: null, dueOdometer: 180_000 };
    const s = sender();
    await runPush(fakeStore({ plans: [byKm], fillups: [{ id: 'f', date: Date.UTC(2026, 10, 10, 10), odometer: 179_500 }] }).store, s.send, at);
    expect(s.calls.map(c => c.message.title)).toEqual(['טיפול km']);
    const none = sender();
    await runPush(fakeStore({ vehicles: [{ id: 'v1', deletionPending: true }] }).store, none.send, at);
    expect(none.calls).toHaveLength(0);
  });
  it('tank-level updates without an odometer do not hide the latest real reading', async () => {
    const byKm = { ...plan('km', '2026-11-12'), dueDay: null, dueOdometer: 180_000 };
    const day = (d: number) => Date.UTC(2026, 10, d, 10);
    const observations = [{ id: 'reading', observedAt: day(1), odometer: 179_800 },
      ...Array.from({ length: 15 }, (_, i) => ({ id: `level-${i}`, observedAt: day(2) + i, odometer: null }))];
    const s = sender();
    await runPush(fakeStore({ plans: [byKm], fillups: [{ id: 'f', date: Date.UTC(2026, 9, 1, 10), odometer: 170_000 }], observations }).store, s.send, at);
    expect(s.calls.map(c => c.message.title)).toEqual(['טיפול km']);
  });
  it('preserves the actual category on web and installed Android versions while keeping private FCM data off the lock screen', async () => {
    const docs = { test: { due: '2026-11-15' }, mandatory: { due: '2026-11-15' }, coverage: { type: 'third', due: '2026-11-15' } };
    const s = sender();
    await runPush(fakeStore({ vehicles: [{ id: 'v1', docs }], plans: [] }).store, s.send, at);
    await runPush(fakeStore({ plans: [plan('private-name', '2026-11-12')] }).store, s.send, at);
    expect(s.calls.map(c => c.message.category)).toEqual(['inspection', 'mandatory', 'coverage', 'maintenance']);
    for (const { message } of s.calls) {
      const web = webPushPayload(message);
      const native = nativePushPayload('alice', message);
      expect([web.category, native.category]).toEqual([message.category, message.category]);
      expect(native.title).toBe(web.categoryTitle);
      expect(native.priceTitle).toBe(native.title);
      expect(native.body).toBe(native.priceBody);
      expect(native.body).not.toContain('יש תזכורת חדשה');
      expect(native.title).not.toContain('private-name');
    }
  });
  it('names the car when the account has several', async () => {
    const { store } = fakeStore({ vehicles: [{ id: 'v1', nickname: 'המשפחתית' }, { id: 'v2', nickname: 'השנייה' }] }), s = sender();
    await runPush(store, s.send, at);
    expect(s.calls[0].message.body).toBe('המשפחתית · הטיפול מתקרב');
  });
});

it('routes a native FCM device through the sender and cleans up expired registration', async () => {
  const uid = 'alice';
  const { store } = fakeStore();
  store.subscriptions = async () => [{ uid, id: 'android-install', transport: 'fcm', token: 'test-android-token' }];
  const remove = vi.fn().mockResolvedValue(undefined);
  store.removeSubscription = remove;
  const tx = sender(() => 'gone');
  await expect(runPush(store, tx.send, at)).resolves.toMatchObject({ devices: 1, removed: 1 });
  expect(tx.calls[0]?.device).toBe('android-install');
  expect(remove).toHaveBeenCalledWith(uid, 'android-install', 'fcm');
});

it('delivers each selected calendar threshold once from the actual scheduler, then still delivers due', async () => {
  const {store,sent}=fakeStore({profile:{settings:{reminderAt14Days:true,reminderAt7Days:true}},plans:[plan('timed','2026-11-30')]});
  const s=sender();
  for(const [day,messages] of [['2026-11-15',0],['2026-11-16',1],['2026-11-17',0],['2026-11-22',0],['2026-11-23',1],['2026-11-24',0],['2026-11-30',1]] as const) {
    expect((await runPush(store,s.send,{today:day,now:+new Date(`${day}T11:00:00Z`)})).messages).toBe(messages);
  }
  expect(s.calls.map(item=>item.message.body)).toEqual(['הטיפול מתקרב · שבועיים מראש','הטיפול מתקרב · שבוע מראש','הגיע מועד הטיפול']);
  expect([...sent.values()].map(key=>key.split(':').at(-1))).toEqual(['lead-days-14','lead-days-7','due']);
});

it('delivers separate mileage reminders as new confirmed readings cross each selected milestone', async () => {
  const fillups:RawDoc[]=[];
  const {store,sent}=fakeStore({profile:{settings:{reminderAt500Km:true,reminderAt1000Km:false,reminderAt2000Km:true}},
    plans:[{...plan('mileage','2026-11-30'),dueDay:null,dueOdometer:180_000}],fillups});
  const s=sender();
  for(const [day,odometer,messages] of [['2026-11-21',177_990,0],['2026-11-22',178_005,1],['2026-11-23',179_100,0],['2026-11-24',179_500,1],['2026-11-25',179_550,0]] as const) {
    fillups.push({id:day,date:+new Date(`${day}T10:00:00Z`),odometer});
    expect((await runPush(store,s.send,{today:day,now:+new Date(`${day}T13:00:00Z`)})).messages).toBe(messages);
  }
  expect([...sent.values()].map(key=>key.split(':').at(-1))).toEqual(['lead-km-2000','lead-km-500']);
});

it('runs both legacy fallbacks through the actual sender when older settings turn every option off', async () => {
  const settings = { reminderAt1Day: false, reminderAt3Days: false, reminderAt7Days: false, reminderAt14Days: false,
    reminderAt500Km: false, reminderAt1000Km: false, reminderAt2000Km: false };
  const { store, sent } = fakeStore({ profile: { settings },
    plans: [plan('time', '2026-11-18'), { ...plan('distance', '2026-11-18'), dueDay: null, dueOdometer: 180_000 }],
    fillups: [{ id: 'recent', date: Date.parse('2026-11-11T07:00:00Z'), odometer: 179_000 }] });
  const s = sender();
  expect(await runPush(store, s.send, at)).toMatchObject({ messages: 2, occurrences: 2 });
  expect([...sent.values()].map(key => key.split(':').at(-1)).sort()).toEqual(['lead-days-7', 'lead-km-1000']);
  expect(await runPush(store, s.send, at)).toMatchObject({ messages: 0, occurrences: 0 });
});
