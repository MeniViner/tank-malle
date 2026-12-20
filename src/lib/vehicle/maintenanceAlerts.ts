import { currentMileage, type MileageEvidence, type reminderRows } from './derived';
import { civilDaysBetween } from './documents';
import { DAY_REMINDER_LABELS, KM_REMINDER_LABELS, REMINDER_LEAD_DAYS, REMINDER_LEAD_KM, type notificationPreferences } from './notificationPreferences';

type Reminder = ReturnType<typeof reminderRows>[number];
type Preferences = ReturnType<typeof notificationPreferences>;
export interface MaintenanceAlert {
  plan: Reminder['plan'];
  occurrence: string;
  stage: 'soon' | 'due';
  detail: string;
}

/** Distinct user actions and delivery de-duplication for every milestone in the same maintenance cycle. */
export function maintenanceAlerts(rows: readonly Reminder[], evidence: MileageEvidence[], today: string, prefs: Preferences) {
  if (!prefs.reminders) return [];
  const alerts: MaintenanceAlert[] = [];
  const mileage = prefs.multiThresholds && prefs.km.length ? currentMileage(evidence, today) : null;
  const age = mileage ? civilDaysBetween(mileage.day, today) : null;
  for (const row of rows) {
    if (!row.plan.active || row.due.completed) continue;
    const { plan, occurrence } = row;
    const advance = (detail: string, suffix = '') => alerts.push({ plan, occurrence: occurrence + suffix, stage: 'soon', detail });
    if (row.status === 'due') {
      // Keep the existing due ID and the existing due delivery even with no advance options selected.
      alerts.push({ plan, occurrence, stage: 'due', detail: 'הגיע מועד הטיפול' });
      continue;
    }
    if (!prefs.multiThresholds) {
      if (row.status === 'soon') advance('הטיפול מתקרב');
      continue;
    }
    // A missing odometer does not invalidate a calendar threshold on a dual-trigger plan.
    const remainingDays = row.due.day ? civilDaysBetween(today, row.due.day) : null;
    for (const days of prefs.days) {
      if (remainingDays !== null && remainingDays > 0 && remainingDays <= days) {
        const label = DAY_REMINDER_LABELS[REMINDER_LEAD_DAYS.indexOf(days)];
        advance(`הטיפול מתקרב · ${label} מראש`, `:lead-days-${days}`);
      }
    }
    // For an ambiguous same-day reading, require even its lowest bound to prove
    // the crossing. Never estimate a future reading or use a stale one for an early alert.
    const remainingKm = mileage && age !== null && age >= 0 && age <= 30 && row.due.odometer !== null
      ? row.due.odometer - (mileage.ambiguous ? mileage.minimum : mileage.odometer) : null;
    for (const km of prefs.km) {
      if (remainingKm !== null && remainingKm > 0 && remainingKm <= km) {
        const label = KM_REMINDER_LABELS[REMINDER_LEAD_KM.indexOf(km)];
        advance(`הטיפול מתקרב · ${label} מראש`, `:lead-km-${km}`);
      }
    }
  }
  return alerts;
}
