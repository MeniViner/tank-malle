/**
 * The scanner's feedback loop. No model, no Cloud Function: a scheduled GitHub Action
 * (.github/workflows/scan-learn.yml) runs this with the Admin SDK.
 *
 * 1. Reads the labelled scan attempts (`scanSamples` whose fill-up was saved) of the current engine.
 * 0. Runs daily retention before checking the count and skips tuning unless 10 or more scans were labelled
 *    since the last tuning (or a week has passed). GitHub minutes are free for a public repository;
 *    the limit that matters is Firestore's free daily read quota, hence the count and the cap below.
 * 2. Only independently adjudicated rows may enter tuning. There is no trusted
 *    verification feed yet, so this preserves the current thresholds.
 *    For each threshold (odometer with / without a previous reading, pump) finds the lowest value
 *    that would have kept wrong readings at or under 1% of those shown, moving at most 0.05 per run.
 *    Tightening needs 20 labelled attempts and two wrong readings; loosening needs 200 (`tuneThreshold`).
 * 3. Writes `appConfig/scanTuning`; every device reads it on its next scan (the engine clamps it).
 * 4. Deletes scan pictures older than a year (the privacy policy promises this).
 *
 *   FIREBASE_SERVICE_ACCOUNT='{"type":"service_account",…}' node scripts/scan-learn/learn.mjs [--dry-run] [--days 180]
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8087 GCLOUD_PROJECT=demo-x node scripts/scan-learn/learn.mjs   (emulator, no key)
 */
import { ACCEPT, ACCEPT_RANGE, compatibleAccept } from '../../src/lib/scan/engine/accept.ts';
import { ENGINE_VERSION, hasCompatibleScale } from '../../src/lib/scan/engine/version.ts';
import { eligible, acceptKeyOf, tally, toSampleRow, tuneThreshold, wrongRate, rightRate, readRate } from '../../src/lib/scan/sampleStats.ts';

const args = process.argv.slice(2), dryRun = args.includes('--dry-run');
const days = Number(args[args.indexOf('--days') + 1]) > 0 && args.includes('--days') ? Number(args[args.indexOf('--days') + 1]) : 180;
const RETENTION_DAYS = 365;
/** New labelled scans that make a re-tune worth its reads, the longest wait without one, and the most samples one run reads. */
const MIN_NEW = 10, MAX_WAIT_MS = 7 * 86_400_000, MAX_SAMPLES = 1500;

export async function learn(db, { now = Date.now(), write = true, force = false, log = console.log } = {}) {
  // Retention: pictures older than a year go; the small numeric record stays for long-term trends.
  const old = await db.collection('scanImages').where('createdAt', '<', now - RETENTION_DAYS * 86_400_000).limit(2000).get();
  if (write) for (let i = 0; i < old.docs.length; i += 400) { const batch = db.batch(); old.docs.slice(i, i + 400).forEach(d => batch.delete(d.ref)); await batch.commit(); }
  log(`${write ? 'deleted' : 'would delete'} ${old.size} scan pictures older than ${RETENTION_DAYS} days${write ? '' : ' (dry run: nothing written)'}`);
  const verification='unavailable';
  log('Independent visual verification unavailable. Eligibility unmeasured.');
  const previous = (await db.doc('appConfig/scanTuning').get()).data();
  if (write && !force && previous?.engine === ENGINE_VERSION && now - previous.updatedAt < MAX_WAIT_MS) {
    const fresh = (await db.collection('scanSamples').where('labeledAt', '>', previous.updatedAt).count().get()).data().count;
    if (fresh < MIN_NEW) { log(`${fresh} scans labelled since the last tuning; waiting for ${MIN_NEW}`); return { skipped: true, fresh, verification, expired:old.size }; }
  }
  const snapshot = await db.collection('scanSamples').where('createdAt', '>=', now - days * 86_400_000).orderBy('createdAt', 'desc').limit(MAX_SAMPLES).get();
  const rows = snapshot.docs.flatMap(d => { const r = toSampleRow(d.id, d.data()); return r && r.engine === ENGINE_VERSION ? [r] : []; });
  const current = compatibleAccept(previous?.engine,hasCompatibleScale(previous?.engine) ? previous.accept : null);
  const accept = { ...current }, labeled = {}, notes = [];
  for (const key of Object.keys(ACCEPT)) {
    const mine = rows.filter(r => acceptKeyOf(r) === key && eligible(r)), tuned = tuneThreshold(mine, current[key], ACCEPT_RANGE[key]);
    labeled[key] = mine.filter(r => r.final).length;
    if (!tuned) { notes.push(`${key}: ${labeled[key]} labelled attempts, nothing to change; stays ${current[key]}`); continue; }
    accept[key] = tuned.value;
    notes.push(`${key}: ${current[key]} -> ${tuned.value} (${tuned.labeled} with a guess; at the new value ${tuned.right} right, ${tuned.wrong} wrong shown)`);
  }
  const all = tally(rows), pct = v => v == null ? '—' : `${(v * 100).toFixed(1)}%`;
  log(`engine ${ENGINE_VERSION}: ${all.attempts} attempts in ${days} days · shown ${pct(readRate(all))} · agreement with saves ${pct(rightRate(all))} · differences among labeled reads ${pct(wrongRate(all))}`);
  for (const n of notes) log('  ' + n);
  const changed = Object.keys(ACCEPT).some(k => accept[k] !== current[k]);
  if (write) await db.doc('appConfig/scanTuning').set({ engine: ENGINE_VERSION, accept, labeled, attempts: all.attempts, updatedAt: now, changed });
  return { verification, accept, labeled, changed, attempts: all.attempts, expired: old.size };
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('learn.mjs')) {
  const { initializeApp, cert, applicationDefault } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  const key = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!key && !process.env.FIRESTORE_EMULATOR_HOST) { console.error('FIREBASE_SERVICE_ACCOUNT is not set (see .github/workflows/fuel-prices.yml for the one-time setup).'); process.exit(1); }
  initializeApp(key ? { credential: cert(JSON.parse(key)) } : { credential: applicationDefault(), projectId: process.env.GCLOUD_PROJECT });
  await learn(getFirestore(), { write: !dryRun, force: args.includes('--force') });
}
