import { bits, type ScanSampleRow, type ResponseCode } from './sampleStats';

/** Reporting only. No threshold tuning or OCR behaviour depends on these counters. */
export type AttemptClass = 'automatic' | 'confirmed' | 'manual' | 'failed' | 'cancelled' | 'legacy' | 'unknown';
export type ReaderClass = 'local' | 'cloud' | 'none' | 'legacy' | 'unknown';
export type CloudClass = 'delivered' | 'offered' | 'miss' | 'preflight' | 'none' | 'unknown';
const cancelled: ResponseCode[] = ['cancelled', 'abandoned', 'expired', 'rejected'];

export function attemptClass(row: ScanSampleRow): AttemptClass {
  const e = row.evidence;
  if (!e) return 'legacy';
  if (e.response === 'auto' || e.response === 'confirmed')
    return e.offered && (e.delivery === 'local' || e.delivery === 'cloud')
      && (e.response === 'auto' ? row.outcome === 'read' : row.outcome === 'unreadable')
      ? e.response === 'auto' ? 'automatic' : 'confirmed' : 'unknown';
  if (e.delivery !== 'none') return 'unknown';
  if (e.response === 'manual') return 'manual';
  if (e.response === 'failed') return 'failed';
  return cancelled.includes(e.response) ? 'cancelled' : 'unknown';
}

export function deliveryReader(row: ScanSampleRow): ReaderClass {
  const result = attemptClass(row);
  if (result === 'legacy' || result === 'unknown') return result;
  return result === 'automatic' || result === 'confirmed' ? row.evidence!.delivery : 'none';
}

/** Legacy fallback reports an offer or miss, but does not establish delivery/confirmation. */
export function cloudClass(row: ScanSampleRow): CloudClass {
  if (row.evidence) {
    const e = row.evidence;
    if (deliveryReader(row) === 'cloud') return 'delivered';
    if (e.stage === 'answer') return 'offered';
    if (e.stage === 'generated' || e.stage === 'miss') return 'miss';
    if (e.stage === 'preflight') return 'preflight';
    if (e.stage === 'eligible' || e.stage === 'off') return 'none';
    return 'unknown';
  }
  return row.fallback === 'read' ? 'offered' : row.fallback === 'miss' ? 'miss' : 'unknown';
}

const categories = ['automatic', 'confirmed', 'manual', 'failed', 'cancelled', 'legacy', 'unknown'] as const;
export const attemptNames: Record<AttemptClass, string> = {
  automatic: 'מסירה אוטומטית', confirmed: 'מסירה באישור', manual: 'מעבר להזנה ידנית',
  failed: 'ללא זיהוי', cancelled: 'בוטל / נדחה / פג', legacy: 'דיווח ישן', unknown: 'דיווח לא מסווג',
};
const counters = () => Object.fromEntries(categories.map(c => [c, 0])) as Record<AttemptClass, number>;
const sessionKey = (row: ScanSampleRow) => JSON.stringify(row.uid && row.session ? [row.uid, row.session] : [row.id]);
const taskKey = (row: ScanSampleRow) => JSON.stringify([sessionKey(row), row.kind]);
const newDelivery = (row: ScanSampleRow) => ['automatic', 'confirmed'].includes(attemptClass(row));

export function adminScanReport(rows: readonly ScanSampleRow[]) {
  const attempts = counters();
  const readers = { local: 0, cloud: 0 };
  const tasks = new Map<string, ScanSampleRow[]>();
  const sessions = new Set<string>();
  const people = new Set<string>();
  const saved = { delivered: 0, comparable: 0, unchanged: 0, changed: 0, missing: 0, protectedOrUnapplied: 0 };
  let provenance = 0, labeled = 0, legacyRead = 0, legacyCompared = 0, legacyUnchanged = 0, v2 = 0, technicalFailure = 0, invalidCapture = 0;
  for (const row of rows) {
    const cls = attemptClass(row);
    attempts[cls]++;
    if (row.evidence) v2++;
    if (row.evidence && ['worker', 'timeout'].includes(row.evidence.recognition)) technicalFailure++;
    if (row.evidence?.recognition === 'invalid') invalidCapture++;
    const reader = deliveryReader(row);
    if (reader === 'local' || reader === 'cloud') readers[reader]++;
    if (row.provenance) provenance++;
    if (row.final) labeled++;
    if (cls === 'legacy' && row.outcome === 'read') {
      legacyRead++;
      if (row.final && row.guess) {
        legacyCompared++;
        if (row.final === row.guess) legacyUnchanged++;
      }
    }
    sessions.add(sessionKey(row));
    if (row.uid) people.add(row.uid);
    const key = taskKey(row), existing = tasks.get(key) ?? [];
    existing.push(row); tasks.set(key, existing);
    if (!newDelivery(row)) continue;
    saved.delivered++;
    if (!row.final) { saved.missing++; continue; }
    // A saved pair is comparable only where both fields were actually applied from this attempt.
    // A manual/derived/protected value or multiple applied attempts cannot establish agreement.
    const p = row.provenance;
    const origins = p && (row.kind === 'pump' ? [p.total,p.liters] : [p.odometer]);
    if (!p || p.multiple !== false || (row.evidence?.protected ?? 0) !== 0
      || p.applied !== (row.kind === 'pump' ? bits.total | bits.liters : bits.odometer)
      || !origins?.every(origin => ['local','localConfirmed','cloud','cloudConfirmed','manual'].includes(origin))) {
      saved.protectedOrUnapplied++; continue;
    }
    saved.comparable++;
    if (row.final === row.evidence?.offered) saved.unchanged++;
    else saved.changed++;
  }

  const taskResults = { automatic: 0, confirmed: 0, manual: 0, noDelivery: 0, unknown: 0, firstAutomatic: 0 };
  for (const group of tasks.values()) {
    const classes = group.map(attemptClass);
    // Observed delivery anywhere in the window, not the final outcome of the entire session.
    if (classes.includes('automatic')) {
      taskResults.automatic++;
      if (group.some(r => r.attempt === 1 && attemptClass(r) === 'automatic')) taskResults.firstAutomatic++;
    } else if (classes.includes('confirmed')) taskResults.confirmed++;
    else if (classes.includes('legacy') || classes.includes('unknown')) taskResults.unknown++;
    else if (classes.includes('manual')) taskResults.manual++;
    else taskResults.noDelivery++;
  }
  return { total: rows.length, attempts, sessions: sessions.size, tasks: tasks.size, taskResults,
    people: people.size, readers, saved, v2, provenance, labeled, legacyRead, legacyCompared, legacyUnchanged, technicalFailure, invalidCapture };
}

/** Rolling window's UTC days, including both partial endpoints. Counts reconcile with table totals. */
export function adminReportByDay(rows: readonly ScanSampleRow[], from: number, to: number) {
  const out = new Map<string, { day: string; automatic: number; confirmed: number; noDelivery: number; legacy: number; unknown: number }>();
  for (let time = Math.floor(from / 86_400_000) * 86_400_000; time <= to; time += 86_400_000) {
    const day = new Date(time).toISOString().slice(0, 10);
    out.set(day, { day, automatic: 0, confirmed: 0, noDelivery: 0, legacy: 0, unknown: 0 });
  }
  for (const row of rows) {
    if (row.createdAt < from || row.createdAt > to) continue;
    const counter = out.get(new Date(row.createdAt).toISOString().slice(0, 10));
    if (!counter) continue;
    const cls = attemptClass(row);
    counter[cls === 'automatic' || cls === 'confirmed' || cls === 'legacy' || cls === 'unknown' ? cls : 'noDelivery']++;
  }
  return [...out.values()];
}

export function adminReportBy<K extends string>(rows: readonly ScanSampleRow[], key: (r: ScanSampleRow) => K) {
  const groups = new Map<K, ScanSampleRow[]>();
  for (const row of rows) {
    const k = key(row), list = groups.get(k) ?? [];
    list.push(row); groups.set(k, list);
  }
  return [...groups].map(([key, list]) => ({ key, report: adminScanReport(list) }))
    .sort((a, b) => b.report.total - a.report.total);
}
