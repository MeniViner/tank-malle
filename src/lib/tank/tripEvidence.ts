import { addLocalDays, startOfLocalDay } from './calendar';
import type { TankEvent } from './observations';

/** A short, non-overlapping phone GPS distance bucket. No coordinates are stored. */
export interface TripDistance {
  start: number;
  end: number;
  km: number;
}
export interface TripEvidence {
  byDay: Map<number, number>;
  observedKm: number;
  /** Fraction of independent odometer distance recorded in recent closed intervals. */
  coverage: number | null;
  intervals: number;
}

function clean(rows: readonly TripDistance[], asOf: number): TripDistance[] {
  const sorted = rows.filter(row => Number.isSafeInteger(row.start) && row.start > 0
    && Number.isSafeInteger(row.end) && row.end <= asOf && row.end > row.start
    && row.end - row.start <= 6 * 60_000 && Number.isFinite(row.km) && row.km > 0
    && row.km <= (row.end - row.start) * 220 / 3_600_000).sort((a, b) => a.start - b.start || a.end - b.end);
  const result: TripDistance[] = [];
  // Retries with identical data are one bucket. Disagreeing overlaps have no unique distance.
  for (let i = 0; i < sorted.length;) {
    const first = sorted[i++];
    let end = first.end, conflict = false;
    while (i < sorted.length && sorted[i].start < end) {
      const next = sorted[i++];
      conflict ||= first.start !== next.start || first.end !== next.end || first.km !== next.km;
      end = Math.max(end, next.end);
    }
    if (!conflict) result.push(first);
  }
  return result;
}

/** Estimate capture coverage only from distance closed by real odometers before the projection. */
function calibrate(rows: readonly TripDistance[], events: readonly TankEvent[], cutoff: number) {
  const ratios: number[] = [];
  let previous: { at: number; km: number } | undefined;
  let index = 0;
  for (const event of events) {
    if (event.at > cutoff) break;
    if (event.kind === 'fillup' && event.continuityBreakBefore) {
      ratios.length = 0;
      previous = undefined;
    }
    if (event.odometer === null) continue;
    const km = event.odometer;
    if (previous && km < previous.km) ratios.length = 0;
    if (previous && km - previous.km >= 30 && event.at > previous.at) {
      let captured = 0;
      while (index < rows.length && rows[index].end <= event.at) {
        if (rows[index].start >= previous.at) captured += rows[index].km;
        index++;
      }
      // An interval with no trips is evidence of missing coverage, too.
      ratios.push(captured / (km - previous.km));
      if (ratios.length > 3) ratios.shift();
    } else if (previous && km >= previous.km && event.at > previous.at) {
      continue; // Accumulate several short odometer updates into a useful interval.
    }
    previous = { at: event.at, km };
  }
  const consistent = ratios.length === 3 && ratios.every(r => r >= 0.85 && r <= 1.08)
    && Math.max(...ratios) - Math.min(...ratios) <= 0.12;
  return { intervals: ratios.length, coverage: consistent ? Math.min(1, [...ratios].sort((a,b) => a-b)[1]) : null };
}

export function prepareTripEvidence(input: readonly TripDistance[], events: readonly TankEvent[],
  from: number, now: number, zone: string): TripEvidence {
  const rows = clean(input, now);
  const byDay = new Map<number, number>();
  let observedKm = 0;
  for (const row of rows) {
    if (row.start < from) continue; // A bucket crossing a real reading cannot be split at that reading reliably.
    const day = startOfLocalDay(row.start, zone);
    const next = addLocalDays(day, 1, zone);
    const firstKm = row.km * (Math.min(next, row.end) - row.start) / (row.end - row.start);
    byDay.set(day, (byDay.get(day) ?? 0) + firstKm);
    if (row.end > next) byDay.set(next, (byDay.get(next) ?? 0) + row.km - firstKm);
    observedKm += row.km;
  }
  return { byDay, observedKm, ...calibrate(rows, events, from) };
}

/** Sparse capture establishes a floor. Consistently calibrated capture can replace a typical day's routine. */
export function distanceForDay(routine: number, gps: number, coverage: number | null): number {
  if (gps <= 0) return routine;
  return coverage === null ? Math.max(routine, gps) : gps / coverage;
}
