import { pushDigest, type PushDigestInput } from '../push/digest';
import { addCivilDays } from '../vehicle/snooze';
import { currentMileage, mileageEvidence } from '../vehicle/derived';
import { prepareTripEvidence, type TripDistance } from '../tank/tripEvidence';
import { localDay } from '../maintenance/model';
import { int } from '../format';
import type { Fillup } from '../types';
import type { TankObservation } from '../tank/types';

export interface CarReminder {
  category: string;
  title: string;
  body: string;
  url: string;
  occurrence: string;
}

/** Device-only calendar for a receiver opened while the phone WebView is asleep. */
export function carReminderDays(input: PushDigestInput, trips: readonly TripDistance[], now: number) {
  const days: Record<string, CarReminder[]> = {};
  if (input.settings.reminderNotifications === false) return days;
  const snapshot: PushDigestInput = { ...input,
    fillups: input.fillups.filter(row => row.date <= now),
    observations: input.observations.filter(row => row.observedAt <= now),
    care: {...input.care, serviceEvents: input.care.serviceEvents.filter(row => row.day <= input.today),
      odometerReadings: input.care.odometerReadings.filter(row => row.day <= input.today)} };
  const evidence = mileageEvidence(snapshot.fillups as Fillup[], snapshot.observations as TankObservation[], snapshot.care);
  const reading = currentMileage(evidence, input.today);
  let projected = snapshot.observations;
  let odometer = 0;
  if (reading && !reading.ambiguous && trips.length) {
    // A day-only garage reading can overlap any drive on that date.
    const from = reading.at ?? new Date(addCivilDays(reading.day, 1) + 'T00:00:00').getTime();
    const km = prepareTripEvidence(trips, [], from, now, Intl.DateTimeFormat().resolvedOptions().timeZone).observedKm;
    if (km >= 1) {
      odometer = reading.odometer + Math.floor(km);
      projected = [...snapshot.observations, { id: 'temporary-car-distance', observedAt: now, odometer }];
    }
  }
  for (let offset = 0; offset < 7; offset++) {
    const today = addCivilDays(input.today, offset);
    const actual = pushDigest({ ...snapshot, today });
    const items = projected === snapshot.observations ? actual : pushDigest({ ...snapshot, today, observations: projected });
    days[today] = items.sort((a,b) => Number(b.urgent) - Number(a.urgent)).map(item => {
      const estimated = item.category === 'maintenance' && !actual.some(row =>
        row.occurrence === item.occurrence && row.stage === item.stage);
      return { category: item.category, title: item.title, occurrence: item.occurrence, url: item.url,
        body: estimated ? item.body + ' · לפי GPS, כ־' + int(odometer) + ' ק״מ נכון ל־' + localDay(new Date(now)) : item.body };
    }).slice(0, 12);
  }
  return days;
}
