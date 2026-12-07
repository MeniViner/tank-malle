/**
 * Modern fill-up mutations use Firestore transactions, not version-only writes.
 * Legacy patches may leave version/writeId unchanged. The transaction reads and
 * compares the editor's immutable base on EVERY attempt; Firestore's server
 * read-version precondition closes the race between that check and the commit.
 * Offline transactions fail safely: the already-journaled input remains in the
 * durable outbox for explicit retry. Never fall back to an unconditional write.
 */
import { getDocFromCache, getDocFromServer, runTransaction, type DocumentReference, type Firestore } from "firebase/firestore";
import { fillupBaseMatches } from "./writesBase";
export { fillupBaseMatches } from "./writesBase";
import type { OutboxOpType, OutboxPayload } from "./outbox";
import { requireRestorableVehicle } from './vehicleRestoreGuard';

export class FillupConflictError extends Error {
  readonly code = "conflict";
  readonly serverImage: OutboxPayload | null;
  constructor(serverImage: OutboxPayload | null) {
    super("הרשומה השתנתה בשרת — הנתונים שלך נשמרו במכשיר להשוואה ולניסיון חוזר");
    this.serverImage = serverImage;
  }
}

/** The vehicle history listener may still be loading when a marked stop is reopened. */
export async function parkedFillupExists(ref: DocumentReference): Promise<boolean> {
  const cached = await getDocFromCache(ref).catch(() => null);
  if (cached?.exists()) return true;
  if (!navigator.onLine) return false;

  // A slow connection must still allow the guarded creation to enter the offline journal.
  // Its transaction checks the document again before writing.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      getDocFromServer(ref).then(snapshot => snapshot.exists(), () => false),
      new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(false), 1500); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function conditionalFillupWrite(
  db: Firestore,
  ref: DocumentReference,
  opType: OutboxOpType,
  data: OutboxPayload | null,
  before: OutboxPayload | null,
  /** Undo may recreate an absent document OR restore an unchanged base. */
  restore = false,
  stillCurrent: () => boolean = () => true,
): Promise<void> {
  return runTransaction(db, async transaction => {
    if (!stillCurrent()) throw Object.assign(new Error('הרכב או החשבון התחלפו'), { code: 'scope-changed' });
    if (restore && opType !== 'delete') await requireRestorableVehicle(transaction, ref, stillCurrent);
    const snapshot = await transaction.get(ref);
    if (!stillCurrent()) throw Object.assign(new Error('הרכב או החשבון התחלפו'), { code: 'scope-changed' });
    const server = snapshot.exists() ? snapshot.data() as OutboxPayload : null;
    if (opType === "delete") {
      if (!server) return; // idempotent retry
      if (!before || !fillupBaseMatches(before, server)) throw new FillupConflictError(server);
      transaction.delete(ref);
      return;
    }
    if (!data) throw new Error("missing fill-up payload");
    if (server && fillupBaseMatches(data, server)) return; // already acknowledged
    if (opType === "update" || (restore && server)) {
      if (!server || !before || !fillupBaseMatches(before, server)) throw new FillupConflictError(server);
    } else if (server) {
      throw new FillupConflictError(server); // create must never overwrite
    }
    if (opType === "update") transaction.update(ref, data);
    else transaction.set(ref, data);
  });
}
