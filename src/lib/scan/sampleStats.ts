/** Accuracy figures from scan samples (see `samples.ts`); pure, shared by the Admin screen and scripts/scan-learn. */

export type ScanSampleRow = {
  evidence?:AttemptEvidence; provenance?:Provenance;
  id: string; uid: string; createdAt: number; day: string; appVersion: string; engine: number;
  kind: 'pump' | 'odometer'; source: 'camera' | 'file'; session: string; attempt: number;
  outcome: 'read' | 'unreadable'; guess: string | null; confidence: number | null;
  fallback?: 'read' | 'miss';
  ms: number; frames: number; seconds: number; journal: boolean; platform: string;
  final: string | null; result: 'match' | 'corrected' | 'manual' | null;
};

/** Reads a stored document defensively; anything malformed is dropped. */
export function toSampleRow(id: string, d: Record<string, unknown>): ScanSampleRow | null {
  const text = (v: unknown, max = 64) => typeof v === 'string' ? v.slice(0, max) : '', number = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : 0;
  if ((d.kind !== 'pump' && d.kind !== 'odometer') || (d.outcome !== 'read' && d.outcome !== 'unreadable') || !number(d.createdAt)) return null;
  return {
    ...((d.evidence as AttemptEvidence)?.v===2?{evidence:d.evidence as AttemptEvidence,
      provenance:d.provenance as Provenance|undefined}:{}),
    id, uid: text(d.uid, 128), createdAt: number(d.createdAt), day: text(d.day, 10) || new Date(number(d.createdAt)).toISOString().slice(0, 10),
    appVersion: text(d.appVersion, 20) || '?', engine: number(d.engine), kind: d.kind, source: d.source === 'file' ? 'file' : 'camera',
    session: text(d.session) || id, attempt: Math.max(1, number(d.attempt)), outcome: d.outcome, guess: text(d.guess, 40) || null,
    fallback: d.fallback === 'read' || d.fallback === 'miss' ? d.fallback : undefined,
    confidence: typeof d.confidence === 'number' && Number.isFinite(d.confidence) ? d.confidence : null,
    ms: number(d.ms), frames: number(d.frames), seconds: number(d.seconds), journal: d.journal === true, platform: text(d.platform, 12) || 'other',
    final: text(d.final, 40) || null, result: d.result === 'match' || d.result === 'corrected' || d.result === 'manual' ? d.result : null,
  };
}

export type ScanTally = {
  attempts: number; read: number; unreadable: number;
  /** Attempts whose fill-up was saved, so the saved values are available. */
  labeled: number;
  /** Shown and equal to what was saved / shown and then changed by the person. */
  right: number; wrong: number;
  /** No automatic delivery, recorded guess agreed with the save. */
  missedRight: number; typed: number;
};
const empty = (): ScanTally => ({ attempts: 0, read: 0, unreadable: 0, labeled: 0, right: 0, wrong: 0, missedRight: 0, typed: 0 });

export function tally(rows: readonly ScanSampleRow[]): ScanTally {
  const t = empty();
  for (const r of rows) {
    t.attempts++; if (r.outcome === 'read') t.read++; else t.unreadable++;
    if (!r.final) continue;
    t.labeled++;
    if (r.outcome === 'read') { if (r.guess === r.final) t.right++; else t.wrong++; }
    else { t.typed++; if (r.guess && r.guess === r.final) t.missedRight++; }
  }
  return t;
}

/** Share of a count, or null when there is nothing to divide by (shown as "—", never as 0%). */
export const share = (part: number, whole: number): number | null => whole > 0 ? part / whole : null;
export const readRate = (t: ScanTally) => share(t.read, t.attempts);
/** Of the attempts whose save is known: shown and right. */
export const rightRate = (t: ScanTally) => share(t.right, t.labeled);
/** Of the readings shown whose save is known: wrong. The number to keep near zero. */
export const wrongRate = (t: ScanTally) => share(t.wrong, t.right + t.wrong);

export function groupBy<K extends string>(rows: readonly ScanSampleRow[], key: (row: ScanSampleRow) => K): { key: K; tally: ScanTally }[] {
  const groups = new Map<K, ScanSampleRow[]>();
  for (const r of rows) { const k = key(r); if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(r); }
  return [...groups].map(([k, list]) => ({ key: k, tally: tally(list) })).sort((a, b) => b.tally.attempts - a.tally.attempts);
}

/** One bar per calendar day (UTC, as stored), oldest first, days without scans included. */
export function byDay(rows: readonly ScanSampleRow[], days: number, now: number): { day: string; right: number; wrong: number; unreadable: number; unknown: number }[] {
  const out = new Map<string, { day: string; right: number; wrong: number; unreadable: number; unknown: number }>();
  for (let i = days - 1; i >= 0; i--) { const day = new Date(now - i * 86_400_000).toISOString().slice(0, 10); out.set(day, { day, right: 0, wrong: 0, unreadable: 0, unknown: 0 }); }
  for (const r of rows) {
    const bar = out.get(r.day); if (!bar) continue;
    if (r.outcome === 'unreadable') bar.unreadable++; else if (!r.final) bar.unknown++; else if (r.guess === r.final) bar.right++; else bar.wrong++;
  }
  return [...out.values()];
}

/**
 * How many tries a person needed. A "task" is one display in one scan session (pump or odometer);
 * it succeeds at the first attempt that showed a reading.
 */
export function triesToRead(rows: readonly ScanSampleRow[]): { tasks: number; first: number; second: number; later: number; never: number } {
  const tasks = new Map<string, ScanSampleRow[]>();
  for (const r of rows) { const k = JSON.stringify([r.uid,r.session,r.kind]); if (!tasks.has(k)) tasks.set(k, []); tasks.get(k)!.push(r); }
  const out = { tasks: tasks.size, first: 0, second: 0, later: 0, never: 0 };
  for (const list of tasks.values()) {
    const hit = list.filter(r => r.outcome === 'read').map(r => r.attempt).sort((a, b) => a - b)[0];
    if (hit == null) out.never++; else if (hit <= 1) out.first++; else if (hit === 2) out.second++; else out.later++;
  }
  return out;
}

export const median = (values: number[]): number | null => values.length ? values.slice().sort((a, b) => a - b)[values.length >> 1] : null;

export type AcceptKey = 'odometer' | 'odometerFirst' | 'pump';
export const acceptKeyOf = (row: Pick<ScanSampleRow, 'kind' | 'journal'>): AcceptKey => row.kind === 'pump' ? 'pump' : row.journal ? 'odometer' : 'odometerFirst';

/**
 * The lowest threshold that would have kept wrong readings at or under `maxWrong` of those shown,
 * on labelled attempts (each carries the engine's best guess and its confidence, shown or not).
 * Returns null without enough evidence; never moves more than `maxStep` from `current`, inside `range`.
 */
export function tuneThreshold(rows: readonly ScanSampleRow[], current: number, range: readonly [number, number], options: { maxWrong?: number; minLabeled?: number; minTighten?: number; maxStep?: number } = {}):
  { value: number; labeled: number; right: number; wrong: number } | null {
  const { maxWrong = .01, minLabeled = 200, minTighten = 20, maxStep = .05 } = options;
  // Evidence is a guess the threshold alone decided on: one that was shown, or one from a single
  // picture. A camera session that ended without a reading keeps the guess of its most confident
  // frame, which was never shown (the camera needs two frames that agree) and is often a stray misread.
  const known = rows.filter(r => r.fallback !== 'read' && r.final && r.guess && r.confidence != null && (r.outcome === 'read' || r.source === 'file'));
  // Few attempts cannot show that a lower threshold is safe, but two wrong readings shown are
  // reason enough to raise it: with little evidence the threshold only moves up.
  const few = known.length < minLabeled;
  if (few) {
    const shown = known.filter(r => r.confidence! >= current), wrong = shown.filter(r => r.guess !== r.final).length;
    if (known.length < minTighten || wrong < 2 || wrong / shown.length <= maxWrong) return null;
  }
  const lo = few ? current : Math.max(range[0], current - maxStep), hi = Math.min(range[1], current + maxStep);
  let best: { value: number; labeled: number; right: number; wrong: number } | null = null;
  for (let t = hi; t >= lo - 1e-9; t -= .01) {
    const value = Math.round(t * 100) / 100, shown = known.filter(r => r.confidence! >= value), wrong = shown.filter(r => r.guess !== r.final).length;
    // Walking down from the strictest allowed value: stop at the first one that lets too many wrong readings through.
    if (shown.length && wrong / shown.length > maxWrong) break;
    best = { value, labeled: known.length, right: shown.length - wrong, wrong };
  }
  if (best) return best;
  const value = Math.round(hi * 100) / 100, shown = known.filter(r => r.confidence! >= value), wrong = shown.filter(r => r.guess !== r.final).length;
  return { value, labeled: known.length, right: shown.length - wrong, wrong };
}

export type ScanFinal = { total: string; liters: string; odometer: string };
/** One comparable string per reading: "123456" for an odometer, "287.60|40.000" for a pump. */
export function readingKey(kind: 'pump' | 'odometer', values: Partial<ScanFinal> | null): string | null {
  if (!values) return null;
  const v = values as Partial<ScanFinal>;
  if (kind === 'odometer') { const n = Number(v.odometer); return v.odometer && Number.isFinite(n) && n > 0 ? String(Math.round(n)) : null; }
  const total = Number(v.total), liters = Number(v.liters);
  return v.total && v.liters && Number.isFinite(total) && Number.isFinite(liters) && total > 0 && liters > 0 ? `${total.toFixed(2)}|${liters.toFixed(3)}` : null;
}


export type ScanLabel = 'match' | 'corrected' | 'manual';
/** What a saved value says about an attempt: legacy agreement codes only. */
export function labelOf(outcome: 'read' | 'unreadable', guess: string | null, final: string): ScanLabel {
  return outcome === 'unreadable' ? 'manual' : guess === final ? 'match' : 'corrected';
}


export type ResponseCode='auto'|'confirmed'|'expired'|'rejected'|'manual'|'cancelled'|'abandoned'|'failed';
export type Trace={
  presented?:boolean;
  capture?:'live'|'gallery'|'native';
  response?:ResponseCode;
  decision?:'single'|'hold'|'gap'|'deliver'|'suggest'|'expired'|'duplicate'|'conflict'|'reset';
  reason?:'first'|'history'|'temporal'|'uncertain'|'rival'|'none'|'arithmetic'|'precision'|'disagreement';
  stage?:'off'|'eligible'|'preflight'|'generated'|'miss'|'answer';
  threshold:number;
};
export type AttemptEvidence=Required<Omit<Trace,'presented'>> & {
  v:2; build:string; local:string|null; offered:string|null; raw:number|null;
  recognition:'read'|'empty'|'weak'|'invalid'|'worker'|'timeout'|'cancelled'|'unknown';
  delivery:'local'|'cloud'|'none'; protected:number;
};
export type Origin='local'|'localConfirmed'|'cloud'|'cloudConfirmed'|'manual'|'derived'|'suggested'|'protected'|'restored'|'import'|'unknown';
export type Origins=Record<'total'|'liters'|'price'|'odometer',Origin>;
export type Provenance=Origins & {applied:number; multiple:boolean};
export const bits={total:1,liters:2,odometer:4};

type Identity=Pick<ScanSampleRow,'uid'|'session'|'id'|'attempt'|'engine'|'kind'> & {vehicle:string};
// Only the caller's independent, blinded adjudication may supply this proof.
// Vehicle binding is external. Neither a document field nor agreement grants it.
export function eligible(r:ScanSampleRow,vehicle?:string,proof?:Identity & {visual:string;independent:true}){
  const p=r.provenance,e=r.evidence;
  if(!vehicle||!proof?.independent||!p||!e||e.v!==2||p.multiple!==false||e.protected!==0||
    e.delivery!=='local'||e.recognition!=='read'||!['auto','confirmed'].includes(e.response)||
    !['off','eligible'].includes(e.stage)||r.fallback||!r.final||!r.result||!e.local||e.local!==r.guess||e.offered!==e.local||
    e.raw==null||!Number.isFinite(e.raw)||e.raw<0||e.raw>1||proof.visual!==r.final||
    vehicle!==proof.vehicle||!r.uid||!r.session||!r.id||r.attempt!==1||
    !(['uid','session','id','attempt','engine','kind'] as const).every(k=>proof[k]===r[k]))return false;
  if((e.response==='auto')!==(r.outcome==='read')||!Number.isInteger(r.engine)||r.engine<1)return false;
  const fields=r.kind==='pump'?['total','liters'] as const:['odometer'] as const;
  return p.applied===(r.kind==='pump'?3:4)&&fields.every(k=>p[k]==='manual'||p[k]===(e.response==='auto'?'local':'localConfirmed'));
}

export function terminalCounts(rows:readonly ScanSampleRow[]){
  const counts={legacy:0,auto:0,confirmed:0,expired:0,rejected:0,manual:0,cancelled:0,abandoned:0,
    invalid:0,worker:0,timeout:0,empty:0,weak:0,unknown:0};
  for(const {evidence:e} of rows){
    if(!e){counts.legacy++;continue;}
    if(e.response!=='failed'){counts[e.response]++;continue;}
    const failure=e.recognition;
    counts[failure==='read'?'unknown':failure]++;
  }
  return counts;
}

/** The presented value belongs to reporting, not to the legacy training guess. */
export const offeredReading = (row: ScanSampleRow) => row.evidence?.offered ?? row.guess;

export function operational(rows:readonly ScanSampleRow[]){
  const counts={attempts:rows.length,tasks:triesToRead(rows).tasks,legacy:0,automatic:0,assisted:0,local:0,cloud:0,
    cancelled:0,failed:0,invalid:0,manual:0,derived:0,unknown:0,missing:0,corrected:0,eligible:null as number|null};
  for(const r of rows){
    const e=r.evidence,p=r.provenance;
    if(!r.final)counts.missing++;
    const keys=r.kind==='pump'?['total','liters'] as const:['odometer'] as const;
    if(r.final&&(!p||keys.some(k=>['restored','unknown'].includes(p[k]))))counts.unknown++;
    if(!e){counts.legacy++;continue;}
    if(e.delivery!=='none')counts[e.delivery]++;
    if(e.response==='auto')counts.automatic++;
    if(e.response==='confirmed')counts.assisted++;
    if(e.response==='manual')counts.manual++;
    if(['cancelled','rejected','expired','abandoned'].includes(e.response))counts.cancelled++;
    if(e.recognition==='invalid')counts.invalid++;
    if(e.response==='failed')counts.failed++;
    if(p&&keys.some(k=>p[k]==='derived'))counts.derived++;
    const offered=offeredReading(r);
    if(p&&r.final&&offered&&keys.some((k,i)=>p[k]==='manual'&&(p.applied&bits[k])&&
      r.final!.split('|')[i]!==offered.split('|')[i]))counts.corrected++;

  }
  return counts;
}
