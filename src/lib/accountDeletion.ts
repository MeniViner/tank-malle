import { tireAirPrefix, tireAirKey } from "./tireAirReminder";
import { anonymizeSharedAuthors, eraseVehicleSharing, leaveAllSharedVehicles } from "./vehicleSharing";
import { VEHICLE_COLLECTIONS as CARE_COLLECTIONS } from "./vehicle/model";
import {
  collection, deleteDoc, doc, getDocFromServer, getDocsFromServer, query,
  serverTimestamp, setDoc, where, writeBatch, type Firestore, type Query,
} from "firebase/firestore";
import { deleteLegacyScanData } from "./scan/legacyCorrections";
import { withdrawBenchmark } from "./benchmarks";
import { withdrawCostBenchmarks } from "./costBenchmarks";

export interface DeletionResult {
  ok: boolean;
  deleted: string[];
  failed: string[];
  needsReauth?: boolean;
}

export const ACCOUNT_DELETION_ENTRY = "/account?delete=1";

export function isAccountDeletionEntry({ pathname, search }: { pathname: string; search: string }): boolean {
  return pathname === "/account" && new URLSearchParams(search).get("delete") === "1";
}

const deletionKey = (uid: string) => `tm.deleting.${uid}`;
export function isAccountDeleting(uid: string): boolean {
  try { return localStorage.getItem(deletionKey(uid)) === "1"; } catch { return false; }
}
export function markAccountDeleting(uid: string): void {
  localStorage.setItem(deletionKey(uid), "1");
}
export function clearAccountLocalStorage(uid: string): void {
  const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
  for (const key of keys) {
    if (key && ((key.startsWith("tm.cache.v") && key.includes(`.${uid}.`)) ||
      key.startsWith(`tm.fillup-draft.v1.${uid}.`) ||
      key.startsWith(`tm.care-draft.v1.${encodeURIComponent(uid)}.`) || key.startsWith(tireAirPrefix(uid)))) localStorage.removeItem(key);
  }
}
/**
 * The local-data step of account deletion: the account's localStorage keys and
 * whatever the retired experimental scanner left on the device (IndexedDB;
 * device-wide, never synced, may hold 1-bit crops of pump displays). A failure
 * is thrown so the step stays retryable and the identity is kept.
 */
export async function clearAccountLocalData(uid: string, clearScanCorrections: () => Promise<void> = deleteLegacyScanData): Promise<void> {
  clearAccountLocalStorage(uid);
  if(typeof sessionStorage!=="undefined")sessionStorage.removeItem("tm.shared.active."+uid);
  await clearScanCorrections();
}
export function clearVehicleLocalDrafts(uid:string,vehicleId:string): void {
  const prefixes=[`tm.care-draft.v1.${encodeURIComponent(uid)}.${encodeURIComponent(vehicleId)}.`,`tm.fillup-draft.v1.${uid}.${vehicleId}.`];
  const keys=Array.from({length:localStorage.length},(_,i)=>localStorage.key(i));
  for(const key of keys)if(key&&(key === tireAirKey(uid,vehicleId) || prefixes.some(prefix=>key.startsWith(prefix))))localStorage.removeItem(key);
}
export function finishAccountDeletion(uid: string): void {
  localStorage.removeItem(deletionKey(uid));
}

/** Server-only reads: an empty offline cache is never proof of erasure. */
export async function eraseQuery(db: Firestore, target: Query): Promise<void> {
  const snapshot = await getDocsFromServer(target);
  for (let i = 0; i < snapshot.docs.length; i += 400) {
    const batch = writeBatch(db);
    snapshot.docs.slice(i, i + 400).forEach((entry) => batch.delete(entry.ref));
    await batch.commit();
  }
  if (!(await getDocsFromServer(target)).empty) throw new Error("deletion-not-confirmed");
}

/** All steps are retryable. The identity is retained on ANY failed prerequisite. */
export async function runAccountDeletion(steps: {
  reauthenticate: () => Promise<boolean>;
  preflight: () => Promise<void>;
  data: { label: string; run: () => Promise<void> }[];
  profile: () => Promise<void>;
  local: () => Promise<void>;
  identity: () => Promise<void>;
}): Promise<DeletionResult> {
  const deleted: string[] = [];
  try {
    if (!(await steps.reauthenticate())) return { ok: false, deleted, failed: [], needsReauth: true };
  } catch { return { ok: false, deleted, failed: [], needsReauth: true }; }
  for (const step of [
    { label: "pending-writes", run: steps.preflight }, ...steps.data,
    { label: "profile", run: steps.profile }, { label: "local-cache", run: steps.local },
    { label: "auth", run: steps.identity },
  ]) {
    try { await step.run(); if (step.label !== "pending-writes") deleted.push(step.label); }
    catch { return { ok: false, deleted, failed: [step.label] }; }
  }
  return { ok: true, deleted, failed: [] };
}

export function accountDataDeletionSteps(db: Firestore, uid: string, verifiedEmail?: string|null) {
  return [
    // A server-side guard prevents other open tabs from adding new personal
    // records while the bounded deletion walks the account's collections.
    { label: "deletion-lock", run: () => setDoc(doc(db, "users", uid), { deletionPending: true, costDeletionAttemptAt: serverTimestamp(), settings: { shareTcoBenchmarks: false } }, { merge: true }) },
    { label: "sharing-attribution", run: () => anonymizeSharedAuthors(db,uid) },
    { label: "sharing", run: async () => { await eraseVehicleSharing(db, uid); await leaveAllSharedVehicles(db, uid, verifiedEmail); } },
    { label: "cost-benchmark", run: async () => { if (!await withdrawCostBenchmarks(uid, db)) throw new Error("cost-withdrawal-unconfirmed"); } },
    { label: "vehicles", run: async () => {
      const vehicles = await getDocsFromServer(collection(db, "users", uid, "vehicles"));
      for (const vehicle of vehicles.docs) {
        for (const name of ["fillups", "observations", "tankPlans", "recordAuthors", ...CARE_COLLECTIONS]) await eraseQuery(db, collection(vehicle.ref, name));
        await deleteDoc(vehicle.ref);
      }
      if (!(await getDocsFromServer(collection(db, "users", uid, "vehicles"))).empty) throw new Error("vehicles-remain");
    } },
    ...["stationPriceReports", "personalPriceRules", "importBatches", "pushSubscriptions", "nativePushDevices", "pushSent"].map((name) => ({
      label: name, run: () => eraseQuery(db, collection(db, "users", uid, name)),
    })),
    { label: "benchmark", run: () => withdrawBenchmark(uid, [], db) },
    { label: "summary", run: async () => {
      const ref = doc(db, "userSummaries", uid);
      await deleteDoc(ref);
      if ((await getDocFromServer(ref)).exists()) throw new Error("summary-remains");
    } },
    { label: "feedback", run: () => eraseQuery(db, query(collection(db, "feedback"), where("uid", "==", uid))) },
    ...["scanImages", "scanSamples"].map((name) => ({
      label: name, run: () => eraseQuery(db, query(collection(db, name), where("uid", "==", uid))),
    })),
  ];
}
