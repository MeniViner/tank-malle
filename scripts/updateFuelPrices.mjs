/**
 * Regular refresh of regulated fuel prices and confirmed upcoming notices, without a Cloud Function.
 *
 * The scheduled function in `functions/` needs Blaze. This does the same job
 * from anywhere that can run Node periodically — GitHub Actions, in our case —
 * which is free and stays free. See .github/workflows/fuel-prices.yml.
 *
 *   # print what it would write, no credentials needed
 *   node scripts/updateFuelPrices.mjs --dry-run
 *
 *   # write it (a service-account key, by path or inline JSON)
 *   GOOGLE_APPLICATION_CREDENTIALS=key.json node scripts/updateFuelPrices.mjs
 *   FIREBASE_SERVICE_ACCOUNT='{"type":"service_account",…}' node scripts/…
 *
 * WHAT IT READS. The Ministry of Energy publishes monthly and mid-month announcements at
 * gov.il/he/pages/fuel-<month>-<year>, and that page states the maximum
 * consumer price for 95-octane self-service including VAT, plus the
 * full-service surcharge in agorot. That is the only figure Israel regulates:
 * 98 and diesel are not, and this script never invents one for them.
 *
 * The page is behind Cloudflare, which refuses some datacentre IPs outright,
 * so a direct read and a public text-extraction proxy are tried first. The
 * scheduled job also reads the Ministry's official PDF when neither can provide
 * a dated notice (requires pdftotext, provided by the GitHub workflow).
 *
 * MANUAL VS SCHEDULED — THE POLICY (docs/PRICE-SOURCE-AND-CONFIDENCE-MODEL.md §9)
 *
 *   • The job always records what it read in
 *     `byFuelType.95.self.scheduledHistory[<month>]`, and always reports the
 *     run in `automation` (attempt / success / failure / error / month / price
 *     / route / project). Every run leaves a trace, including a failed one.
 *   • If an admin has set `byFuelType.95.self.manualOverride` AFTER the latest publication in the SAME
 *     month the job read, the job does NOT touch `current`, `history[month]`
 *     or `source`: the admin's figure keeps winning for that month. The run
 *     logs "manual override for <month> kept".
 *   • An override for an OLDER month is left in place — the app only applies
 *     it inside its own month — and the job writes the new month normally.
 *   • Otherwise the job writes `current`, `history[month]`, `source:
 *     "scheduled"` and the legacy top-level `current`/`history`, as before.
 *   • An admin restores the automatic value from the admin console
 *     ("החזרת הערך האוטומטי"), which clears the override and copies
 *     `scheduledHistory[month]` back into `history[month]` and `current`.
 *
 * FAILURE IS VISIBLE. When no price can be read, the job writes only the
 * `automation` block (attempt, failure time, error text) and exits 1, so the
 * workflow shows red AND the admin console shows why. The previous price stays
 * — a stale but correct price beats a confidently wrong one.
 *
 * `--dry-run` never writes anything, in either branch, and prints the same
 * plan it would have written.
 */

import { execFile } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const DRY_RUN = process.argv.includes("--dry-run");

import { priceChange } from '../src/lib/prices/priceChange.ts';
import { readPublicPrices, parsePublicAnnouncement, priceTimeline, noticeFromReading, israelMidnight, NOTICE_FRESHNESS_MS } from '../src/lib/prices/publicSource.ts';
function monthKey(date) { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit' }).format(date).slice(0, 7); }
export function parseAnnouncement(raw) {
  const p = parsePublicAnnouncement(raw);
  return p ? { selfService: p.price, fullService: p.fullService } : null;
}
/** The Ministry publishes the attachment under the same notice slug. */
export function officialPdfUrl(noticeUrl) {
  const match = /^https:\/\/www\.gov\.il\/he\/pages\/(fuel-[a-z]+(?:-\d{1,2})?-\d{4})$/.exec(noticeUrl);
  return match ? `https://www.gov.il/BlobFolder/news/${match[1]}/he/${match[1]}.pdf` : null;
}

export function normalizePdfNotice(text) {
  // Poppler sometimes extracts a right-to-left parenthesized date as
  // "( )01.12.2026". Correct the delimiters; never infer or rewrite the date.
  return text.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/\(\s*\)(\d{1,2}[./]\d{1,2}[./]\d{4})(?![\d./–—-])/g, '($1) ')
    .replace(/\.(?=תוספת בעד שירות מלא)/g, '. ')
    .replace(/(\d)(?=אגורות)/g, '$1 ');
}

async function readOfficialPdf(noticeUrl) {
  const url = officialPdfUrl(noticeUrl);
  if (!url) return null;
  const maxBytes = 4 * 1024 * 1024;
  try {
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(10_000) });
    if (!response.ok || !response.body || !/^application\/pdf(?:;|$)/i.test(response.headers.get('content-type') ?? '')
        || Number(response.headers.get('content-length')) > maxBytes) {
      await response.body?.cancel();
      return null;
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > maxBytes) return null;
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks);
    if (bytes.subarray(0, 5).toString('ascii') !== '%PDF-') return null;
    const text = await new Promise((resolve, reject) => {
      const child = execFile('pdftotext', ['-f', '1', '-l', '1', '-enc', 'UTF-8', '-', '-'],
        { timeout: 5_000, maxBuffer: 128 * 1024 }, (error, stdout) => error ? reject(error) : resolve(stdout));
      child.stdin.on('error', reject);
      child.stdin.end(bytes);
    });
    return normalizePdfNotice(text);
  } catch (error) {
    // No attachment can establish a price if it could not be fetched/read.
    // Make a missing local PDF reader visible without logging remote contents.
    if (error.code === 'ENOENT') console.warn('Official PDF fallback needs pdftotext (poppler-utils).');
    return null;
  }
}

export async function readCurrentPrice(now = new Date()) {
  const snapshot = await readPublicPrices(now.getTime(), fetch, readOfficialPdf);
  const current = snapshot.notices.filter(p => p.effectiveFrom <= now.getTime()).at(-1);
  return { ...snapshot, ...current, selfService: current?.price };
}

/** Retry the source read only. Firestore and notifications are outside this loop. */
export async function readPriceWithRetries(readPrice = readCurrentPrice, wait = delay) {
  const retryDelays = [25_000, 60_000];
  for (let attempt = 0; ; attempt++) {
    const now = new Date();
    try {
      return { now, reading: { ok: true, ...(await readPrice(now)) } };
    } catch (error) {
      if (attempt === retryDelays.length) return { now, reading: { ok: false, error: error.message } };
      console.warn(`Official fuel notice read failed (attempt ${attempt + 1}); retrying in ${retryDelays[attempt] / 1000}s.`);
      await wait(retryDelays[attempt]);
    }
  }
}

async function credentials() {
  const inline = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (inline) return JSON.parse(inline);

  const path = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (path) return JSON.parse(await readFile(path, "utf8"));

  throw new Error(
    "set FIREBASE_SERVICE_ACCOUNT (inline JSON) or GOOGLE_APPLICATION_CREDENTIALS (path)",
  );
}

/** `Timestamp`, `Date` or a number → epoch ms, so the policy can compare months. */
function toMillis(value) {
  if (value == null) return null;
  if (typeof value === "number") return value;
  if (value instanceof Date) return value.getTime();
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.seconds === "number") return value.seconds * 1000;
  return null;
}

/**
 * The write, decided from the existing document and the reading. Pure, so the
 * policy above is unit-tested without Firestore.
 *
 * @param existing  the current `appConfig/fuelPrices` data, or undefined
 * @param reading   `{ ok: true, selfService, fullService, month, url, via }`
 *                  or `{ ok: false, error }`
 * @param now       the run's timestamp (a Date)
 * @param projectId the Firestore project the write targets
 * @returns `{ payload, keptOverride, summary }` — `payload` is merged into the
 *          document (`set(..., { merge: true })`), `keptOverride` says whether
 *          a same-month admin figure was left in force
 */
export function planWrite(existing, reading, now, projectId = null) {
  const attemptAt = now;
  if (reading.ok && Array.isArray(reading.notices)) return planSnapshot(existing, reading, now, projectId);

  if (!reading.ok) {
    return {
      keptOverride: false,
      summary: `failure recorded: ${reading.error}`,
      payload: {
        automation: {
          lastAttemptAt: attemptAt,
          lastFailureAt: attemptAt,
          lastError: String(reading.error).slice(0, 1000),
          targetProjectId: projectId,
        },
      },
    };
  }

  const { selfService, fullService, month, via } = reading;
  const effectiveFrom = reading.effectiveFrom != null ? new Date(reading.effectiveFrom) : new Date(israelMidnight(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1));

  if (effectiveFrom.getTime() > now.getTime()) {
    if (reading.effectiveDateSource === 'notice') return planSnapshot(existing, { notices: [{ ...reading, price: selfService }], readAt: now.getTime() }, now, projectId);
    return planWrite(existing, { ok: false, error: 'Unconfirmed future price retained separately; active price unchanged' }, now, projectId);
  }
  const previousAt = toMillis(existing?.byFuelType?.['95']?.self?.current?.effectiveFrom);
  if (previousAt && previousAt > effectiveFrom.getTime()) {
    return planWrite(existing, { ok: false, error: 'Source returned an older publication; previous price retained' }, now, projectId);
  }

  const automation = {
    lastAttemptAt: attemptAt,
    lastSuccessAt: attemptAt,
    lastError: null,
    lastReadMonth: month,
    lastReadPrice: selfService,
    lastVia: via ?? null,
    targetProjectId: projectId,
  };

  /** One fuel-type/service-mode series, in the shape the app reads. */
  const scheduledSeries = (price, mode) => ({
    current: { pricePerLiter: price, effectiveFrom, updatedAt: attemptAt },
    history: { [month]: price },
    scheduledHistory: { [month]: price },
    source: "scheduled",
    retrievedAt: attemptAt,
    sourceUrl: reading.url ?? null,
    timeline: priceTimeline(
      { ...existing?.byFuelType?.['95']?.[mode], current: { ...existing?.byFuelType?.['95']?.[mode]?.current, effectiveFrom: toMillis(existing?.byFuelType?.['95']?.[mode]?.current?.effectiveFrom) } },
      { month, effectiveFrom: effectiveFrom.getTime(), price }),
  });

  const override = existing?.byFuelType?.["95"]?.self?.manualOverride;
  const overrideMonth =
    override && typeof override.month === "string"
      ? override.month
      : override?.setAt != null
        ? monthKey(new Date(toMillis(override.setAt)))
        : null;

  if (override && overrideMonth === month && (!reading.effectiveFrom || toMillis(override.setAt) >= reading.effectiveFrom)) {
    // The admin's figure keeps winning for this month. Record what the
    // ministry says, so it can be restored and compared, but do not replace
    // the effective price or the source tag.
    return {
      keptOverride: true,
      summary: `manual override for ${month} kept (admin ₪${override.pricePerLiter}, ministry ₪${selfService})`,
      payload: {
        byFuelType: {
          95: {
            self: { scheduledHistory: { [month]: selfService }, retrievedAt: attemptAt },
            ...(fullService ? { full: scheduledSeries(fullService, 'full') } : {}),
          },
        },
        automation,
      },
    };
  }

  return {
    keptOverride: false,
    summary: `wrote ₪${selfService} for ${month}`,
    payload: {
      byFuelType: {
        95: {
          self: { ...scheduledSeries(selfService, 'self'), ...(overrideMonth === month ? { manualOverride: null } : {}) },
          ...(fullService ? { full: scheduledSeries(fullService, 'full') } : {}),
        },
      },
      // The legacy top-level fields, still read by the adapter for older
      // clients. Same figure, same month — never a different one.
      current: { pricePerLiter: selfService, effectiveFrom, updatedAt: attemptAt },
      history: { [month]: selfService },
      source: "gov.il",
      automation,
    },
  };
}


/** Batch evidence survives missed app openings; future entries never overwrite active legacy fields. */
function planSnapshot(existing, snapshot, now, projectId) {
  const at = now.getTime();
  const readings = snapshot.notices.filter(p => noticeFromReading(p) && p.readAt <= at);
  const selfNotices = { ...existing?.byFuelType?.['95']?.self?.notices };
  const fullNotices = { ...existing?.byFuelType?.['95']?.full?.notices };
  for (const notices of [selfNotices, fullNotices]) {
    for (const notice of Object.values(notices)) {
      if (notice && toMillis(notice.retrievedAt) < toMillis(notice.effectiveFrom) && (toMillis(notice.retrievedAt) ?? 0) <= snapshot.readAt
          && snapshot.checkedUrls?.includes(notice.sourceUrl)
          && !readings.some(p => p.url === notice.sourceUrl && p.effectiveFrom === toMillis(notice.effectiveFrom))) {
        // A tombstone survives Firestore's recursive merge and is reversible by a later verified notice.
        notices[toMillis(notice.effectiveFrom)] = { ...notice, retrievedAt: snapshot.readAt, withdrawn: true };
      }
    }
  }
  const accepted = [];
  for (const reading of readings) {
    const notice = noticeFromReading(reading);
    if ((toMillis(selfNotices[notice.effectiveFrom]?.retrievedAt) ?? 0) > notice.retrievedAt) continue;
    selfNotices[notice.effectiveFrom] = notice;
    const full = noticeFromReading(reading, true);
    if (full && (toMillis(fullNotices[full.effectiveFrom]?.retrievedAt) ?? 0) <= full.retrievedAt) fullNotices[full.effectiveFrom] = full;
    accepted.push(reading);
  }
  const active = accepted.filter(p => p.effectiveFrom <= at && p.effectiveFrom - p.readAt <= NOTICE_FRESHNESS_MS).sort((a, b) => a.effectiveFrom - b.effectiveFrom).at(-1);
  const previousAt = toMillis(existing?.byFuelType?.['95']?.self?.current?.effectiveFrom) ?? 0;
  const latestRead = accepted.at(-1);
  const withdrawnCurrent = selfNotices[previousAt]?.withdrawn === true;
  // An advance-only price can be withdrawn after midnight. Allow the prior verified active reading to restore the pointer.
  const writeExisting = withdrawnCurrent ? { ...existing, byFuelType: { ...existing?.byFuelType, '95': { ...existing?.byFuelType?.['95'],
    self: { ...existing?.byFuelType?.['95']?.self, current: null },
  } } } : existing;
  const plan = active && (active.effectiveFrom >= previousAt || withdrawnCurrent)
    ? planWrite(writeExisting, { ok: true, ...active, selfService: active.price }, now, projectId)
    : { keptOverride: false, summary: 'confirmed notices stored; active price retained', payload: { automation: {
      lastAttemptAt: now, lastSuccessAt: now, lastError: null, targetProjectId: projectId,
      ...(latestRead ? { lastReadMonth: latestRead.month, lastReadPrice: latestRead.price, lastVia: latestRead.via } : {}),
    } } };
  const modes = plan.payload.byFuelType?.['95'] ?? {};
  return { ...plan, summary: `${plan.summary}; ${accepted.filter(p => p.effectiveFrom > at).length} upcoming notice(s)`, payload: {
    ...plan.payload,
    byFuelType: { ...plan.payload.byFuelType, '95': {
      ...modes,
      self: { ...modes.self, notices: selfNotices },
      ...(Object.keys(fullNotices).length ? { full: { ...modes.full, notices: fullNotices } } : {}),
    } },
  } };
}

async function main() {
  // Credentials FIRST, so a failed read can still be reported to the document
  // the admin console watches. In a dry run they are optional.
  let account = null;
  if (DRY_RUN) {
    account = await credentials().catch(() => null);
  } else {
    account = await credentials();
  }
  const projectId = account?.project_id ?? null;
  console.log(`target project: ${projectId ?? "(none — dry run without credentials)"}`);

  const { now, reading } = await readPriceWithRetries();
  if (reading.ok) {
    console.log(`read ${reading.notices.length} official dated notice(s)`);
    console.log(`active source: ${reading.url ?? "not read; existing active price retained"}`);
    if (reading.selfService != null) console.log(`  95 self-service : ₪${reading.selfService} (${reading.month})`);
    console.log(`  95 full service : ${reading.fullService ? `₪${reading.fullService}` : "not stated"}`);
  } else {
    console.error(reading.error);
  }

  if (DRY_RUN) {
    // Nothing is written in a dry run — not even the failure record — but the
    // plan is printed in full so a local run shows exactly what would happen.
    const plan = planWrite(undefined, reading, now, projectId);
    console.log(`dry run — would ${plan.summary}`);
    console.log(JSON.stringify(plan.payload, null, 2));
    console.log("dry run — nothing written");
    if (!reading.ok) process.exitCode = 1;
    return;
  }

  const { cert, initializeApp } = await import("firebase-admin/app");
  const { getFirestore } = await import("firebase-admin/firestore");

  initializeApp({ credential: cert(account), projectId });
  const db = getFirestore();
  const ref = db.doc("appConfig/fuelPrices");

  const changeRef = db.collection('priceChanges').doc();
  const plan = await db.runTransaction(async tx => {
    const snapshot = await tx.get(ref);
    const existing = snapshot.data();
    const decision = planWrite(existing, reading, now, projectId);
    const next = decision.payload.byFuelType?.['95']?.self;
    if (next?.current && next.source) {
      const typed = existing?.byFuelType?.['95']?.self;
      const previous = { current: typed?.current ?? existing?.current,
        source: typed?.source ?? (existing?.current ? existing.source === 'gov.il' ? 'scheduled' : 'manual' : undefined) };
      const change = priceChange('95', previous, next.current.pricePerLiter, next.source, now.getTime());
      if (change) tx.set(changeRef, { ...change, recordedAt: now });
    }
    tx.set(ref, decision.payload, { merge: true });
    return decision;
  });
  console.log(`${plan.summary} → appConfig/fuelPrices in ${projectId}`);

  if (!reading.ok) {
    // The failure is now on record for the admin console; the workflow still
    // goes red on purpose so it is noticed in GitHub as well.
    process.exitCode = 1;
  }
}

// Only run when executed directly, so the parser and the policy can be
// imported by the unit tests without the script trying to reach gov.il.
const invokedDirectly =
  process.argv[1] != null && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
