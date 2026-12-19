import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { notificationPreferences, THRESHOLD_FIELDS } from '../../src/lib/vehicle/notificationPreferences';

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-reminder-preferences', firestore: {
    host: '127.0.0.1', port: Number(process.env.RULES_FIRESTORE_PORT ?? 8080),
    rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'),
  } });
});
afterAll(async () => { await env?.cleanup(); });
beforeEach(async () => { await env.clearFirestore(); });

const profile = (uid = 'alice') => doc(env.authenticatedContext(uid).firestore(), 'users', uid);
const all = (value: boolean) => Object.fromEntries(THRESHOLD_FIELDS.map(field => [field, value]));

it('accepts omitted fields and true or false fields on both profile creation and single-field updates', async () => {
  await assertSucceeds(setDoc(profile('omitted'), { settings: { theme: 'dark' } }));
  await assertSucceeds(setDoc(profile('on'), { settings: all(true) }));
  await assertSucceeds(setDoc(profile('off'), { settings: all(false) }));
  for (const field of THRESHOLD_FIELDS) {
    await assertSucceeds(updateDoc(profile('omitted'), { [`settings.${field}`]: true }));
    await assertSucceeds(updateDoc(profile('omitted'), { [`settings.${field}`]: false }));
  }
});

it('rejects null for each of the optional fields on both create and update', async () => {
  await assertSucceeds(setDoc(profile(), { settings: {} }));
  for (const field of THRESHOLD_FIELDS) {
    await assertFails(setDoc(profile('new'), { settings: { [field]: null } }));
    await assertFails(updateDoc(profile(), { [`settings.${field}`]: null }));
  }
});

it('reads a legacy all-off document and keeps independent legacy fallbacks valid on update', async () => {
  await assertSucceeds(setDoc(profile(), { settings: all(false) }));
  const read = async () => (await assertSucceeds(getDoc(profile()))).get('settings');
  expect(notificationPreferences(await read())).toMatchObject({ days: [7], km: [1000] });
  await assertSucceeds(updateDoc(profile(), { 'settings.reminderLeadDays': 3, 'settings.reminderLeadKm': 2000 }));
  expect(notificationPreferences(await read())).toMatchObject({ days: [3], km: [2000] });
  await assertSucceeds(setDoc(profile('legacy'), { settings: { reminderLeadDays: 14, reminderLeadKm: 500 } }));
  const legacy = (await assertSucceeds(getDoc(profile('legacy')))).get('settings');
  expect(notificationPreferences(legacy)).toMatchObject({ days: [14], km: [500] });
});
