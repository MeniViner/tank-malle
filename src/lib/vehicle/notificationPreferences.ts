import type { UserSettings } from '../types';
export const REMINDER_LEAD_DAYS = [1, 3, 7, 14] as const;
export const REMINDER_LEAD_KM = [500, 1000, 2000] as const;
// Independent boolean leaves let two quick taps (or two devices) keep both choices.
export const DAY_REMINDER_FIELDS = ['reminderAt1Day','reminderAt3Days','reminderAt7Days','reminderAt14Days'] as const satisfies readonly (keyof UserSettings)[];
export const KM_REMINDER_FIELDS = ['reminderAt500Km','reminderAt1000Km','reminderAt2000Km'] as const satisfies readonly (keyof UserSettings)[];
export const THRESHOLD_FIELDS = [...DAY_REMINDER_FIELDS, ...KM_REMINDER_FIELDS] as const;
export type ReminderThresholdField = typeof THRESHOLD_FIELDS[number];
export type NotificationPreferenceField = ReminderThresholdField |
  'reminderNotifications' | 'issueNotifications' | 'syncNotifications' | 'priceNotifications';

export function isThresholdField(field: NotificationPreferenceField): field is ReminderThresholdField {
  return THRESHOLD_FIELDS.some(key => key === field);
}

export function isLastReminderThreshold(settings: Partial<UserSettings>, field: ReminderThresholdField) {
  const { days, km } = notificationPreferences(settings);
  return (days.length === 1 && DAY_REMINDER_FIELDS.some((key,i) => key === field && REMINDER_LEAD_DAYS[i] === days[0])) ||
    (km.length === 1 && KM_REMINDER_FIELDS.some((key,i) => key === field && REMINDER_LEAD_KM[i] === km[0]));
}

export function reminderThresholdSelected(settings: Partial<UserSettings>, field: ReminderThresholdField) {
  const prefs = notificationPreferences(settings);
  return DAY_REMINDER_FIELDS.some((key, i) => key === field && prefs.days.includes(REMINDER_LEAD_DAYS[i])) ||
    KM_REMINDER_FIELDS.some((key, i) => key === field && prefs.km.includes(REMINDER_LEAD_KM[i]));
}
export const DAY_REMINDER_LABELS = ['יום', '3 ימים', 'שבוע', 'שבועיים'] as const;
export const KM_REMINDER_LABELS = ['500 ק״מ', '1,000 ק״מ', '2,000 ק״מ'] as const;

export function notificationPreferences(settings: Partial<UserSettings>) {
  const legacyDays = REMINDER_LEAD_DAYS.find(value => value === settings.reminderLeadDays) ?? 7;
  const legacyKm = REMINDER_LEAD_KM.find(value => value === settings.reminderLeadKm) ?? 1000;
  // Missing per-option fields inherit only the legacy selection on that axis.
  // Explicit false survives reload. A legacy empty group still has one effective choice for its axis.
  const pickedDays = REMINDER_LEAD_DAYS.filter((value,i) => typeof settings[DAY_REMINDER_FIELDS[i]] === 'boolean' ? settings[DAY_REMINDER_FIELDS[i]] : value === legacyDays);
  const pickedKm = REMINDER_LEAD_KM.filter((value,i) => typeof settings[KM_REMINDER_FIELDS[i]] === 'boolean' ? settings[KM_REMINDER_FIELDS[i]] : value === legacyKm);
  const days = pickedDays.length ? pickedDays : [legacyDays];
  const km = pickedKm.length ? pickedKm : [legacyKm];
  return {
    reminders: settings.reminderNotifications !== false,
    issues: settings.issueNotifications !== false,
    sync: settings.syncNotifications !== false,
    prices: settings.priceNotifications !== false,
    days, km, leadDays: days.at(-1) ?? 0, leadKm: km.at(-1) ?? 0,
    multiThresholds: THRESHOLD_FIELDS.some(key => typeof settings[key] === 'boolean'),
  };
}
