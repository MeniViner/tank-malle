export const MAX_PARKING_MINUTES = 1440;
export type ParkingReminderChoice = 'timer' | 'clock';
export type ParkingReminder = { id: string; dueAt: number; reached: boolean };

export function parkingReminderTime(choice: ParkingReminderChoice, value: string, now: Date): number | null {
  const from = now.getTime();
  if (!Number.isFinite(from)) return null;
  if (choice === 'timer') {
    if (!/^\d{1,4}$/.test(value)) return null;
    const minutes = Number(value);
    return minutes >= 1 && minutes <= MAX_PARKING_MINUTES ? from + minutes * 60_000 : null;
  }
  const time = /^(\d{2}):(\d{2})$/.exec(value);
  if (!time) return null;
  const hour = Number(time[1]), minute = Number(time[2]);
  if (hour > 23 || minute > 59) return null;
  const dayOffset = hour * 60 + minute <= now.getHours() * 60 + now.getMinutes() ? 1 : 0;
  const due = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, hour, minute);
  // Reject wall-clock times that do not exist on a DST transition, instead of shifting the user's alarm.
  return due.getHours() === hour && due.getMinutes() === minute && +due > from ? +due : null;
}

export const parkingReminderKey = (uid: string) => `tm.parking-reminder.v1.${encodeURIComponent(uid)}`;
export function parseParkingReminder(value: string | null): ParkingReminder | null {
  if (!value) return null;
  try {
    const row = JSON.parse(value);
    return typeof row?.id === 'string' && /^[A-Za-z0-9-]{1,80}$/.test(row.id) && Number.isSafeInteger(row.dueAt) && row.dueAt > 0 && row.dueAt <= 253402300799999 && typeof row.reached === 'boolean' ? row : null;
  } catch { return null; }
}
export function parkingReminderCalendar(reminder: Pick<ParkingReminder, 'id' | 'dueAt'>, now = new Date()) {
  const stamp = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, '');
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Tank Malle//Parking reminder//HE','BEGIN:VEVENT',
    `UID:parking-${reminder.id}@tank-malle.web.app`,`DTSTAMP:${stamp(now)}`,`DTSTART:${stamp(new Date(reminder.dueAt))}`,
    'DURATION:PT5M','SUMMARY:זמן לסיים את החניה','BEGIN:VALARM','ACTION:DISPLAY','TRIGGER:PT0M',
    'DESCRIPTION:זמן לסיים את החניה','END:VALARM','END:VEVENT','END:VCALENDAR',''].join('\r\n');
}
