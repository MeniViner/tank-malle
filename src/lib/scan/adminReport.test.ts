import { describe, expect, it } from 'vitest';
import type { AttemptEvidence, ScanSampleRow } from './sampleStats';
import { adminScanReport, adminReportByDay, attemptClass, cloudClass, deliveryReader } from './adminReport';

const now = Date.UTC(2026, 11, 24, 10);
const evidence: AttemptEvidence = { v: 2, build: 'test', threshold: .7, capture: 'live', response: 'auto',
  decision: 'deliver', reason: 'none', stage: 'off', protected: 0, local: '1000', offered: '1000',
  raw: .9, recognition: 'read', delivery: 'local' };
const row = (id: string, patch: Partial<ScanSampleRow> = {}): ScanSampleRow => ({
  id, uid: 'one', session: 'same', createdAt: now, day: '2026-12-24', appVersion: '1.12.0', engine: 11,
  kind: 'odometer', source: 'camera', attempt: 1, outcome: 'read', guess: '1000', confidence: .9,
  ms: 1, frames: 1, seconds: 1, journal: true, platform: 'android', final: null, result: null, ...patch,
});
const confirmed = { ...evidence, response: 'confirmed', delivery: 'cloud', stage: 'answer' } as const;
const failed = { ...evidence, response: 'failed', delivery: 'none', offered: null, recognition: 'worker' } as const;

describe('owner OCR metrics', () => {
  it('partitions every sampled attempt and scopes sessions to account and display tasks', () => {
    const rows = [
      row('auto', { evidence }),
      row('confirm', { evidence: confirmed, outcome: 'unreadable', attempt: 2 }),
      row('failed', { evidence: failed, outcome: 'unreadable', session: 'failed' }),
      row('legacy', { uid: 'another', kind: 'pump' }),
      row('manual', { evidence: { ...failed, response: 'manual' }, kind: 'pump' }),
      row('malformed', { evidence: { ...evidence, offered: null }, session: 'bad' }),
    ];
    const report = adminScanReport(rows);
    expect(report.attempts).toEqual({ automatic: 1, confirmed: 1, manual: 1, failed: 1, cancelled: 0, legacy: 1, unknown: 1 });
    expect(report.readers).toEqual({ local: 1, cloud: 1 });
    expect(report.sessions).toBe(4);
    expect(report.tasks).toBe(5);
    expect(report.taskResults).toEqual({ automatic: 1, confirmed: 0, manual: 1, noDelivery: 1, unknown: 2, firstAutomatic: 1 });
    expect(report.v2).toBe(5);
    expect(report.legacyRead).toBe(1);
    expect(report.technicalFailure).toBe(2);
  });
  it('does not turn a human-approved suggestion into an automatic failure or legacy read into a verified success', () => {
    expect(attemptClass(row('approved', { evidence: confirmed, outcome: 'unreadable', guess: null }))).toBe('confirmed');
    expect(deliveryReader(row('legacy', { fallback: 'read' }))).toBe('legacy');
    expect(cloudClass(row('legacy', { fallback: 'read' }))).toBe('offered');
    expect(cloudClass(row('expired', { evidence: { ...confirmed, response: 'expired', delivery: 'none' } }))).toBe('offered');
    expect(cloudClass(row('miss', { evidence: { ...failed, stage: 'miss' } }))).toBe('miss');
  });
  it('makes save agreement available only for applied uncontaminated readings', () => {
    const p = { applied: 4, multiple: false, odometer: 'local', total: 'unknown', liters: 'unknown', price: 'unknown' } as const;
    const report = adminScanReport([
      row('agree', { evidence, provenance: p, final: '1000' }),
      row('changed', { evidence, provenance: {...p, odometer:'manual'}, final: '1001' }),
      row('missing', { evidence }),
      row('multiple', { evidence, provenance: {...p, multiple:true}, final: '1000' }),
      row('legacy', { final: '1000' }),
      row('confirm', { evidence: confirmed, provenance: p, final: '1000', outcome: 'unreadable', guess: null }),
    ]);
    expect(report.saved).toEqual({ delivered: 5, comparable: 3, unchanged: 2, changed: 1, missing: 1, protectedOrUnapplied: 1 });
  });
  it('includes both UTC boundary days and reconciles every filtered attempt', () => {
    const from = now - 86_400_000;
    const points = adminReportByDay([row('old', { createdAt: from, evidence }), row('new', { evidence: confirmed, outcome:'unreadable' }), row('legacy')], from, now);
    expect(points).toEqual([
      { day: '2026-12-23', automatic: 1, confirmed: 0, noDelivery: 0, legacy: 0, unknown: 0 },
      { day: '2026-12-24', automatic: 0, confirmed: 1, noDelivery: 0, legacy: 1, unknown: 0 },
    ]);
  });
});
