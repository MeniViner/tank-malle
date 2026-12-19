import type { OutboxOperation, OutboxPayload } from './outbox';
import { DEFAULT_SETTINGS, type UserSettings } from './types';
import { THRESHOLD_FIELDS } from './vehicle/notificationPreferences';
import { genericPayloadMatches } from './writesPayload';

const keys = ['theme','accentColor','customAccent','units','activeVehicleId','onboardingDone','shareBenchmarks','shareTcoBenchmarks',
  'quickEntry','reminderNotifications','issueNotifications','syncNotifications','priceNotifications','reminderLeadDays','reminderLeadKm',...THRESHOLD_FIELDS] as const satisfies readonly (keyof UserSettings)[];
type SettingKey = typeof keys[number];
const marker = 'settingsPatchV1';
const keySet = new Set<string>(keys);
const field = (value: unknown) => value === null || typeof value === 'string' || typeof value === 'boolean' ||
  typeof value === 'number' && Number.isFinite(value);
function map(value: unknown): OutboxPayload | null { return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as OutboxPayload : null; }

/** Store one leaf per operation so recovery on the shared profile doesn't retire unrelated edits. */
export function preferenceEntries(current: UserSettings, patch: Partial<UserSettings>) {
  return keys.flatMap(key => {
    const value = patch[key];
    return Object.hasOwn(patch, key) && value !== undefined && field(value) ? [{
      key, value, payload: { [marker]: true, settings: { [key]: value } },
      beforeImage: { settings: { [key]: current[key] ?? null } },
    }] : [];
  });
}

export function preferenceEdit(op: OutboxOperation): {key: SettingKey; value: unknown} | null {
  if (op.kind !== 'settings.update' || op.opType !== 'update' || op.path !== `users/${op.uid}` || op.vehicleId !== null || op.payload?.[marker] !== true) return null;
  const settings = map(op.payload.settings);
  if (!settings) return null;
  const pairs = Object.entries(settings);
  if (pairs.length !== 1 || !keySet.has(pairs[0][0]) || !field(pairs[0][1])) return null;
  return { key: pairs[0][0] as SettingKey, value: pairs[0][1] };
}
export const isPreferenceEdit = (op: OutboxOperation) => op.kind === 'settings.update' && op.payload?.[marker] === true;
export const preferenceEditMatches = (op: OutboxOperation, data: OutboxPayload) => {
  const edit = preferenceEdit(op);
  return !!edit && genericPayloadMatches({ settings: {[edit.key]: edit.value} }, data);
};

export function preferenceBaseMatches(op: OutboxOperation, data: OutboxPayload | null) {
  const edit = preferenceEdit(op);
  const before = map(op.beforeImage?.settings);
  if (!edit || !op.beforeImage || !data) return false;
  const currentSettings = map(data?.settings);
  if (data?.deletionPending === true) return false;
  const fallback = DEFAULT_SETTINGS[edit.key] ?? null;
  const oldValue = before && Object.hasOwn(before, edit.key) ? before[edit.key] : fallback;
  const newValue = currentSettings && Object.hasOwn(currentSettings, edit.key) ? currentSettings[edit.key] : fallback;
  return field(oldValue) && field(newValue) && oldValue === newValue;
}
/** Pending writes to different leaves of the same document remain independent across reloads. */
export function preferenceRecoveryGroups(ops: readonly OutboxOperation[]) {
  const groups = new Map<string, OutboxOperation[]>();
  for (const op of ops) {
    if (!isPreferenceEdit(op) || op.status === 'conflict') continue;
    const edit = preferenceEdit(op);
    const key = `${op.path}|${edit?.key ?? op.opId}`;
    const group = groups.get(key) ?? [];
    group.push(op); groups.set(key, group);
  }
  return [...groups.values()].map(group => {
    const [newest, ...superseded] = group.sort((a,b) => b.revision - a.revision);
    return { newest, superseded };
  });
}
