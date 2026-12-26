import { compatibleAccept } from './engine/accept';
import { jpeg } from './sampleJpeg';
// Saved values are observations of the form, never independent visual labels.
import { doc, collection, getDoc, getDocFromServer, waitForPendingWrites, updateDoc, writeBatch } from 'firebase/firestore';
import { auth, db } from '../firebase';
import type { Trace, AttemptEvidence, Origin, Provenance } from './sampleStats';
import { APP_VERSION, BUILD_COMMIT } from '../version';
import { ENGINE_VERSION, hasCompatibleScale } from './engine/version';
import type { Accept, DisplayKind, DisplayReading, DisplayResult } from './engine';
import { labelOf, readingKey, type ScanFinal } from './sampleStats';
export type { ScanFinal };

export type ScanSource = 'camera' | 'file';
export type ScanAttempt = {
  trace?:Trace;
  protected?:number;
  /** Local only. Exclude a human choice from automatic learning. */
  confirmed?:boolean;
  kind: DisplayKind; source: ScanSource;
  cloudReading?: DisplayReading | null;
  /** The engine's answer, or null when it never answered (time limit, unreadable file). */
  result: DisplayResult | null;
  /** Camera frames looked at (1 for a file) and seconds from opening to the answer. */
  frames: number; seconds: number; journal: boolean;
};
export type ScanSampleMeta = { uid: string; session: string; attempt: number };
/** What labelling an attempt needs later. Plain data, so a fill-up draft can keep it across a reload. */
export type ScanSampleEntry = { origin?:Origin; applied?:number; provenance?:Provenance; partial?:boolean; id: string; kind: DisplayKind; outcome: 'read' | 'unreadable'; guess: string | null };
/**
 * One fill-up form's scanning: the session that groups its attempts (however often the scanner is
 * opened), the attempt counts per display, and the attempts to label when the fill-up is saved.
 */
export type ScanBook = { session: string; pump: number; odometer: number; samples: ScanSampleEntry[] };

export const newScanBook = (): ScanBook => ({ session: crypto.randomUUID(), pump: 0, odometer: 0, samples: [] });

/** A book restored from a draft, or null when it is not one. */
export function readScanBook(value: unknown): ScanBook | null {
  const b = value as Partial<ScanBook> | null;
  const count = (n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 99;
  if (!b || typeof b !== 'object' || typeof b.session !== 'string' || !b.session || b.session.length > 64 || !count(b.pump) || !count(b.odometer) || !Array.isArray(b.samples)) return null;
  const samples = b.samples.filter((e): e is ScanSampleEntry => !!e && typeof e === 'object' && typeof e.id === 'string' && /^[A-Za-z0-9]{1,40}$/.test(e.id)
    && (e.kind === 'pump' || e.kind === 'odometer') && (e.outcome === 'read' || e.outcome === 'unreadable') && (e.guess === null || typeof e.guess === 'string')).slice(0, 50);
  return { session: b.session, pump: b.pump!, odometer: b.odometer!, samples };
}

const platform = () => { const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent; return /android/i.test(ua) ? 'android' : /iphone|ipad|ipod/i.test(ua) ? 'ios' : 'other'; };
const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;
// Bound optional optical metadata independently of the record.
const unit = (n: number) => Number.isFinite(n) ? round(Math.min(1, Math.max(0, n)), 3) : 0;
const size = (n: number | undefined) => Number.isFinite(n) ? Math.min(20_000, Math.max(0, Math.round(n!))) : 0;

// The optional v2 fields are accepted by the matching Firestore rules. Deploy
// those rules before this client; legacy clients remain compatible.
export const deliveryCounts={pending:0,ack:0,permission:0,missing:0,permanent:0,exhausted:0,encoding:0,storage:0,expired:0,account:0};
const terminal=(error:unknown,n:number)=>{
  const code=(error as {code?:string})?.code;
  if(code==='permission-denied'||code==='unauthenticated')return 'permission';
  if(code==='not-found')return n>=3?'missing':null;
  if(['unavailable','deadline-exceeded','aborted','internal','resource-exhausted','cancelled'].includes(code??''))return n>=3?'exhausted':null;
  return 'permanent';
};
const recorded=new WeakMap<ScanAttempt,{uid:string;session:string;entry:ScanSampleEntry}>();
const creating=new Map<string,Promise<boolean>>();
// SDK persistence owns outstanding mutations. Retry only a rejected promise.
async function send(uid:string,write:()=>Promise<void>){
  deliveryCounts.pending++;
  try{
    for(let n=1;;n++){
      if(auth.currentUser?.uid!==uid){deliveryCounts.account++;return false;}
      try{await write();deliveryCounts.ack++;return true;}
      catch(error){
        const reason=terminal(error,n);
        if(reason){deliveryCounts[reason]++;return false;}
        await new Promise(resolve=>setTimeout(resolve,n*2000));
      }
    }
  }finally{deliveryCounts.pending--;}
}
export function describe(a:ScanAttempt):AttemptEvidence {
  const t=a.trace!,r=a.result,s=r?.sample,raw=s?.confidence??(r?.status==='read'?r.confidence:null);
  const response=t.response??'abandoned';
  return {v:2,build:String(BUILD_COMMIT??'unknown').slice(0,40),threshold:t.threshold,capture:t.capture??(a.source==='camera'?'live':'gallery'),
    response,decision:t.decision??'reset',reason:t.reason??'none',stage:t.stage??'off',protected:a.protected??0,
    local:readingKey(a.kind,r?.status==='read'?r.values:s?.guess??null),
    raw:raw!=null&&Number.isFinite(raw)&&raw>=0&&raw<=1?raw:null,
    recognition:r?.status==='read'?'read':r?.failure??(r?.candidates?'weak':r?.candidates===0?'empty':'unknown'),
    offered:t.presented||response==='auto'||response==='confirmed'?readingKey(a.kind,a.cloudReading??(r?.status==='read'?r.values:null)):null,
    delivery:response==='auto'||response==='confirmed'?a.cloudReading?'cloud':'local':'none'};
}
export function recordScanSample(meta: ScanSampleMeta, attempt: ScanAttempt): ScanSampleEntry | null {
  try {
    if(auth.currentUser?.uid!==meta.uid)return null;
    const prior=recorded.get(attempt);
    if(prior)return prior.uid===meta.uid&&prior.session===meta.session?prior.entry:null;
    const evidence=attempt.trace?describe(attempt):undefined;
    const ref = doc(collection(db, 'scanSamples')), sample = attempt.result?.sample, now = Date.now();
    const withheld=!!attempt.confirmed||!!evidence&&evidence.response!=='auto'&&evidence.response!=='failed';
    const outcome = !withheld&&(!evidence||evidence.response==='auto')&&(attempt.cloudReading || attempt.result?.status === 'read') ? 'read' as const : 'unreadable' as const;
    const guess = withheld?null:readingKey(attempt.kind, attempt.cloudReading ?? (attempt.result?.status === 'read' ? attempt.result.values : sample?.guess ?? null));
    const confidence = withheld||attempt.cloudReading ? null : attempt.result?.status === 'read' ? attempt.result.confidence : sample?.confidence ?? null;
    const payload = {
      ...(evidence?{evidence}:{}),
      uid: meta.uid, createdAt: now, day: new Date(now).toISOString().slice(0, 10), appVersion: APP_VERSION, engine: ENGINE_VERSION,
      kind: attempt.kind, source: attempt.source, session: meta.session, attempt: Math.min(99, Math.max(1, Math.round(meta.attempt))),
      ...(!withheld&&attempt.cloudReading !== undefined ? { fallback: attempt.cloudReading ? 'read' : 'miss' } : {}),
      outcome, guess, confidence: confidence == null || !Number.isFinite(confidence) ? null : round(Math.min(1, Math.max(0, confidence)), 3),
      ms: Math.min(600_000, Math.max(0, Math.round(sample?.ms ?? 0))), frames: Math.min(100_000, Math.max(0, Math.round(attempt.frames))),
      seconds: round(Math.min(3600, Math.max(0, Number.isFinite(attempt.seconds) ? attempt.seconds : 0)), 1), width: size(sample?.width), height: size(sample?.height),
      journal: attempt.journal, platform: platform(), final: null, result: null, labeledAt: null,
    };
    const creation=send(meta.uid,()=>{
      const batch=writeBatch(db);batch.set(ref,payload);return batch.commit();
    });
    creating.set(ref.id,creation);
    void creation.finally(()=>creating.delete(ref.id));
    // Submit existing optional crops only after the parent succeeds. No retry cache of pixels.
    if(sample&&!withheld)try{
      const strips=sample.strips.slice(0,3).flatMap(s=>{
        const data=jpeg(s,.82);
        if(!data){deliveryCounts.encoding++;return [];}
        return [{role:s.role,text:s.text.slice(0,16),confidence:unit(s.confidence),w:s.width,h:s.height,jpeg:data}];
      });
      const data=sample.thumb?jpeg(sample.thumb,.6):null;
      if(sample.thumb&&!data)deliveryCounts.encoding++;
      const thumb=data&&sample.thumb?{w:sample.thumb.width,h:sample.thumb.height,jpeg:data}:null;
      if(strips.length||thumb)void creation.then(ok=>{
        if(ok)void send(meta.uid,()=>{
          const batch=writeBatch(db);
          batch.set(doc(db,'scanImages',ref.id),{uid:meta.uid,createdAt:now,strips,thumb});return batch.commit();
        });
      });
    }catch{deliveryCounts.encoding++;}
    const origin=evidence?.delivery==='cloud'?evidence?.response==='confirmed'?'cloudConfirmed':'cloud':evidence?.response==='confirmed'?'localConfirmed':'local';
    const entry:ScanSampleEntry={id:ref.id,kind:attempt.kind,outcome,guess:withheld?null:guess,
      ...(evidence?{applied:0,...(evidence.delivery!=='none'?{origin}:{})}:{})};
    recorded.set(attempt,{uid:meta.uid,session:meta.session,entry});
    return entry;
  }catch{deliveryCounts.permanent++;return null;}
}

/** Time from saving to labelling: past the five seconds in which the save can still be undone. */
export const LABEL_AFTER_MS = 6_000;

/**
 * Labels waiting for the undo window, kept on the device: closing or reloading the app within
 * those seconds must not lose them. The next start labels whatever is due (flushScanLabels).
 */
type LabelJob = { sending?:boolean; retries?:number; id: string; uid: string; dueAt: number; entries: ScanSampleEntry[]; saved: Partial<ScanFinal> };
const JOBS_KEY = 'tm.scan-labels.v1';
const readJobs = (): LabelJob[] => {
  try {
    const list = JSON.parse(localStorage.getItem(JOBS_KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((j): j is LabelJob => !!j && typeof j.id === 'string' && typeof j.uid === 'string' && Number.isFinite(j.dueAt)
      && Array.isArray(j.entries) && !!j.saved && typeof j.saved === 'object')
      .map(j => ({ ...j, entries: readScanBook({ session: 'stored', pump: 0, odometer: 0, samples: j.entries })?.samples ?? [] })) : [];
  } catch { return []; }
};
const writeJobs = (jobs: LabelJob[]) => {
  try { if (jobs.length) localStorage.setItem(JOBS_KEY, JSON.stringify(jobs)); else localStorage.removeItem(JOBS_KEY); } catch { deliveryCounts.storage++; }
};
const dropJob = (id: string) => writeJobs(readJobs().filter(j => j.id !== id));
const timers = new Map<string, ReturnType<typeof setTimeout>>();

const running=new Set<string>();
function runJob(job:LabelJob){
  clearTimeout(timers.get(job.id));timers.delete(job.id);
  if(auth.currentUser?.uid!==job.uid||running.has(job.id))return;
  running.add(job.id);
  const work=()=>deliverJob(job.id);
  const locks=globalThis.navigator?.locks;
  void (locks?locks.request('scan-label-'+job.id,work):work()).catch(()=>{deliveryCounts.storage++;})
    .finally(()=>running.delete(job.id));
}
async function deliverJob(id:string){
  const current=()=>readJobs().find(j=>j.id===id);
  const job=current();
  if(!job||auth.currentUser?.uid!==job.uid)return;
  const recovering=job.sending;
  const replace=(patch:Partial<LabelJob>)=>writeJobs(readJobs().map(j=>j.id===id?{...j,...patch}:j));
  replace({sending:true});
  deliveryCounts.pending++;
  try{
    if(recovering)await waitForPendingWrites(db);
    for(const entry of job.entries){
      const remove=()=>replace({entries:current()?.entries.filter(e=>e.id!==entry.id)??[],retries:0});
      const final=readingKey(entry.kind,job.saved);
      if(!final&&!entry.partial){deliveryCounts.permanent++;remove();continue;}
      const parent=creating.get(entry.id);
      if(parent&&!(await parent)){deliveryCounts.missing++;remove();continue;}
      if(!current()||auth.currentUser?.uid!==job.uid)return;
      const ref=doc(db,'scanSamples',entry.id);
      if(recovering){
        const snap=await getDocFromServer(ref);
        if(!snap.exists()){deliveryCounts.missing++;remove();continue;}
        const d=snap.data();
        if(d.uid!==job.uid||d.kind!==entry.kind){deliveryCounts.account++;remove();continue;}
        if(d.final!=null||d.provenance){
          if(d.final===final||entry.partial&&d.provenance)deliveryCounts.ack++;
          else deliveryCounts.permanent++;
          remove();continue;
        }
      }
      if(!current()||auth.currentUser?.uid!==job.uid)return;
      const provenance=entry.provenance?{provenance:entry.provenance}:{};
      if(entry.partial&&!entry.provenance){deliveryCounts.permanent++;remove();continue;}
      await updateDoc(ref,entry.partial?provenance:{final,result:labelOf(entry.outcome,entry.guess,final!),labeledAt:Date.now(),...provenance});
      deliveryCounts.ack++;
      remove();
    }
    dropJob(id);
  }catch(error){
    if(!current()||auth.currentUser?.uid!==job.uid)return;
    const n=(current()?.retries??0)+1,reason=terminal(error,n);
    if(reason){
      deliveryCounts[reason]++;
      const rest=current()!.entries.slice(1);
      if(!rest.length){dropJob(id);return;}
      replace({entries:rest,retries:0});
    }else replace({retries:n});
    const dueAt=Date.now()+n*2000;
    replace({dueAt});arm({...job,dueAt},Date.now());
  }finally{deliveryCounts.pending--;}
}
function arm(job: LabelJob, now: number): void {
  clearTimeout(timers.get(job.id));
  timers.set(job.id, setTimeout(() => runJob(job), Math.max(0, job.dueAt - now)));
}

/**
 * Labels once the save can no longer be undone. `cancel` (an undo started) withdraws the label;
 * `flush` labels now, for an undo that failed. An undone save is never labelled: its numbers were
 * not what the person kept.
 */
export function scheduleScanLabels(uid: string, entries: readonly ScanSampleEntry[], saved: Partial<ScanFinal>, delayMs: number | null = LABEL_AFTER_MS) {
  const existing=readJobs();
  if(auth.currentUser?.uid!==uid){deliveryCounts.account++;entries=[];}
  const known=new Set(existing.filter(j=>j.uid===uid).flatMap(j=>j.entries.map(e=>e.id)));
  entries=entries.filter(e=>!known.has(e.id)&&known.add(e.id)).slice(0,50);
  if(existing.length>=50){deliveryCounts.storage++;entries=[];}
  if (!entries.length) return { cancel: () => {}, flush: () => {}, resume: () => {} };
  const now = Date.now();
  // A partial protected pair only needs the origin map. Keep its numbers out of the queue.
  const pump=entries.some(e=>e.kind==='pump'&&!e.partial);
  const job:LabelJob={id:crypto.randomUUID(),uid,dueAt:now+(delayMs ?? 0),
    entries:entries.map(e=>e.partial?{...e,guess:null}:e),
    saved:{...(pump?{total:saved.total,liters:saved.liters}:{}),
      ...(entries.some(e=>e.kind==='odometer')?{odometer:saved.odometer}:{})}};
  writeJobs([...readJobs(), job]);
  // A saved summary can be cancelled until it closes. Keep the job durable
  // for reload recovery, but defer delivery while that summary is open.
  if (delayMs !== null) arm(job, now);
  let held: LabelJob | null = null;
  return {
    resume: () => { if (readJobs().some(j => j.id === job.id)) arm(job, Date.now()); },
    cancel: () => { clearTimeout(timers.get(job.id)); timers.delete(job.id); if (readJobs().some(j => j.id === job.id)) { held = job; dropJob(job.id); } },
    flush: () => { if (held) { const again = held; held = null; writeJobs([...readJobs(), again]); runJob(again); } else runJob(job); },
  };
}

/** At start, for the signed-in account: label what is due, wait for the rest. Jobs older than 30 days are dropped. */
export function flushScanLabels(uid: string, now = Date.now()): void {
  const jobs = readJobs(), fresh = jobs.filter(j => now - j.dueAt < 30 * 86_400_000);
  if (fresh.length !== jobs.length){deliveryCounts.expired+=jobs.length-fresh.length;writeJobs(fresh);}
  for (const job of fresh) if (job.uid === uid) arm(job, now);
}

let tuning: Promise<Partial<Accept> | null> | null = null;
/** Thresholds re-tuned from field data (`appConfig/scanTuning`, written by scripts/scan-learn); the engine clamps them. */
export function loadScanAccept(): Promise<Partial<Accept> | null> {
  tuning ??= getDoc(doc(db, 'appConfig', 'scanTuning')).then(snapshot => {
    const data = snapshot.data();
    return data && hasCompatibleScale(data.engine) && data.accept && typeof data.accept === 'object' ? compatibleAccept(data.engine,data.accept) : null;
  }).catch(() => { tuning = null; return null; });
  return tuning;
}
