import {
  collection, collectionGroup, doc, deleteDoc, getDocsFromServer, limit, onSnapshot, query, runTransaction, serverTimestamp, setDoc, writeBatch,
  Timestamp, where, type DocumentData, type DocumentReference, type Firestore, type Query, type Unsubscribe,
} from "firebase/firestore";

export const SHARING_COLLECTIONS = {
  invites: "vehicleShareInvites",
  requests: "vehicleShareRequests",
  members: "vehicleShareMembers",
} as const;
export const SHARED_RECORD_COLLECTIONS = [
  "fillups", "observations", "tankPlans", "serviceEvents", "maintenancePlans", "vehicleExpenses",
  "odometerReadings", "vehicleIssues",
] as const;
export type SharedRecordCollection = typeof SHARED_RECORD_COLLECTIONS[number];

export interface VehicleShareTarget { ownerUid: string; vehicleId: string }
export interface VehicleShareInvite extends VehicleShareTarget {
  id: string; kind: "link" | "email"; email: string; expiresAt: Timestamp;
}
export interface VehicleShareRequest extends VehicleShareTarget {
  id: string; requesterUid: string; displayName: string; inviteId: string;
}
export interface VehicleShareMember extends VehicleShareTarget {
  id: string; memberUid: string; displayName: string;
}
export interface RecordAuthor { authorUid: string | null; displayName: string; collection: SharedRecordCollection; recordId: string }

const validPart = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const validName = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= 60;
export function shareKey(ownerUid: string, vehicleId: string, memberUid: string): string {
  if (![ownerUid, vehicleId, memberUid].every(validPart)) throw Error("מזהה שיתוף אינו תקין");
  return [ownerUid, vehicleId, memberUid].join(":");
}
export function shareEmail(value: string): string {
  const normalized = value.trim().toLowerCase();
  if (normalized.length > 254 || !/^[^ @]+@[^ @]+\.[^ @]+$/.test(normalized)) throw Error("יש להזין כתובת דוא״ל תקינה");
  return normalized;
}
export function shareDisplayName(value: string): string {
  const normalized = value.trim();
  if (!validName(normalized)) throw Error("יש להזין שם קצר (עד 60 תווים)");
  return normalized;
}
export function sharedVehicleRef(db: Firestore, target: VehicleShareTarget) {
  if (!validPart(target.ownerUid) || !validPart(target.vehicleId)) throw Error("מזהה שיתוף אינו תקין");
  return doc(db, "users", target.ownerUid, "vehicles", target.vehicleId);
}
export function inviteLink(token: string): string {
  if (!validPart(token)) throw Error("הזמנה אינה תקינה");
  return "https://tank-malle.web.app/shared-vehicles?invite=" + encodeURIComponent(token);
}
export function decodeShareInvite(id: string, raw: DocumentData): VehicleShareInvite | null {
  if (!validPart(id) || !validPart(raw.ownerUid) || !validPart(raw.vehicleId) || !(raw.expiresAt instanceof Timestamp)
    || !["link", "email"].includes(raw.kind) || typeof raw.email !== "string") return null;
  return { id, ownerUid: raw.ownerUid, vehicleId: raw.vehicleId, kind: raw.kind, email: raw.email, expiresAt: raw.expiresAt };
}
export function decodeShareRequest(id: string, raw: DocumentData): VehicleShareRequest | null {
  if (!validPart(raw.ownerUid) || !validPart(raw.vehicleId) || !validPart(raw.requesterUid)
    || !validPart(raw.inviteId) || !validName(raw.displayName) || id !== shareKey(raw.ownerUid, raw.vehicleId, raw.requesterUid)) return null;
  return { id, ownerUid: raw.ownerUid, vehicleId: raw.vehicleId, requesterUid: raw.requesterUid, displayName: raw.displayName, inviteId: raw.inviteId };
}
export function decodeShareMember(id: string, raw: DocumentData): VehicleShareMember | null {
  if (!validPart(raw.ownerUid) || !validPart(raw.vehicleId) || !validPart(raw.memberUid)
    || !validName(raw.displayName) || id !== shareKey(raw.ownerUid, raw.vehicleId, raw.memberUid)) return null;
  return { id, ownerUid: raw.ownerUid, vehicleId: raw.vehicleId, memberUid: raw.memberUid, displayName: raw.displayName };
}
export function decodeRecordAuthor(id: string, raw: DocumentData): RecordAuthor | null {
  const anonymized=raw.authorUid===null&&raw.displayName==="";
  if ((!anonymized&&(!validPart(raw.authorUid)||!validName(raw.displayName))) || !validPart(raw.recordId)
    || !SHARED_RECORD_COLLECTIONS.includes(raw.collection) || id !== raw.collection + ":" + raw.recordId) return null;
  return { authorUid: raw.authorUid, displayName: anonymized?"משתמש שנמחק":raw.displayName, collection: raw.collection, recordId: raw.recordId };
}

/** Await server acknowledgement, never display a locally queued approval as an actual membership. */
export async function createShareInvite(db: Firestore, target: VehicleShareTarget, email?: string) {
  sharedVehicleRef(db, target);
  const ref = doc(collection(db, SHARING_COLLECTIONS.invites));
  const normalized = email === undefined ? "" : shareEmail(email);
  await setDoc(ref, { ownerUid: target.ownerUid, vehicleId: target.vehicleId, kind: email === undefined ? "link" : "email",
    email: normalized, createdAt: serverTimestamp(), expiresAt: Timestamp.fromMillis(Date.now() + 7 * 86_400_000) });
  return ref.id;
}
export async function requestSharedVehicle(db: Firestore, invite: VehicleShareInvite, requesterUid: string, displayName: string) {
  const id = shareKey(invite.ownerUid, invite.vehicleId, requesterUid);
  await setDoc(doc(db, SHARING_COLLECTIONS.requests, id), {
    ownerUid: invite.ownerUid, vehicleId: invite.vehicleId, requesterUid,
    inviteId: invite.id, displayName: shareDisplayName(displayName), requestedAt: serverTimestamp(),
  });
}
export async function approveShareRequest(db: Firestore, ownerUid: string, id: string) {
  await runTransaction(db, async transaction => {
    const requestRef = doc(db, SHARING_COLLECTIONS.requests, id);
    const snapshot = await transaction.get(requestRef);
    const request = snapshot.exists() ? decodeShareRequest(snapshot.id, snapshot.data()) : null;
    if (!request || request.ownerUid !== ownerUid) throw Error("הבקשה כבר אינה זמינה");
    transaction.set(doc(db, SHARING_COLLECTIONS.members, id), { ownerUid, vehicleId: request.vehicleId,
      memberUid: request.requesterUid, displayName: request.displayName, approvedAt: serverTimestamp() });
    transaction.delete(requestRef);
  });
}
export const revokeShareInvite = (db: Firestore, id: string) => deleteDoc(doc(db, SHARING_COLLECTIONS.invites, id));
export const removeShareRequest = (db: Firestore, id: string) => deleteDoc(doc(db, SHARING_COLLECTIONS.requests, id));
export const removeShareMember = (db: Firestore, id: string) => deleteDoc(doc(db, SHARING_COLLECTIONS.members, id));

/** Cache can contain data from a previous grant. Sharing state is server-authoritative. */
export function watchSharingRows<T>(target: Query<DocumentData>, decode: (id: string, data: DocumentData) => T | null,
  update: (rows: T[] | null) => void, fail: () => void): Unsubscribe {
  return onSnapshot(target, { includeMetadataChanges: true }, snapshot => {
    if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) { update(null); return; }
    update(snapshot.docs.flatMap(row => { const value = decode(row.id, row.data()); return value ? [value] : []; }));
  }, () => { update(null); fail(); });
}

/** A vehicle erasure must revoke all grants before deleting the original records.
 * An account erasure also revokes grants received from other accounts.
 * Historical author identity is anonymized by the separate deletion step.
 */
export async function eraseVehicleSharing(db: Firestore, ownerUid: string, vehicleId?: string) {
  for (const name of Object.values(SHARING_COLLECTIONS)) {
    const docs = await getDocsFromServer(query(collection(db, name), where("ownerUid", "==", ownerUid)));
    const matching = docs.docs.filter(row => vehicleId === undefined || row.data().vehicleId === vehicleId);
    for (const row of matching) await deleteDoc(row.ref);
  }
}
export async function leaveAllSharedVehicles(db: Firestore, uid: string, verifiedEmail?: string|null) {
  for (const [name, field] of [[SHARING_COLLECTIONS.requests, "requesterUid"], [SHARING_COLLECTIONS.members, "memberUid"]]) {
    const rows = await getDocsFromServer(query(collection(db, name), where(field, "==", uid)));
    for (const row of rows.docs) await deleteDoc(row.ref);
  }
  // Invitations addressed to the account's current verified email can also
  // contain its personal data under another owner's documents.
  if(verifiedEmail){
    const target=query(collection(db,SHARING_COLLECTIONS.invites),where("email","==",shareEmail(verifiedEmail)));
    for(const row of (await getDocsFromServer(target)).docs)await deleteDoc(row.ref);
    if(!(await getDocsFromServer(query(target,limit(1)))).empty)throw Error("share-invitations-remain");
  }
}

/** An account deletion lock prevents new attribution from this account.
 * A narrowly authorized collection-group query locates only its own creator
 * metadata even when the original membership was revoked long ago. Never
 * read or mutate the corresponding record payload. Read back until empty.
 */
export async function anonymizeSharedAuthors(db:Firestore,uid:string){
  const target=query(collectionGroup(db,"recordAuthors"),where("authorUid","==",uid),limit(10));
  while(true){
    const rows=await getDocsFromServer(target);
    if(rows.metadata.fromCache||rows.metadata.hasPendingWrites)throw Error("author-erasure-unconfirmed");
    if(rows.empty)return;
    const batch=writeBatch(db);
    for(const row of rows.docs)batch.update(row.ref,{authorUid:null,displayName:""});
    await batch.commit();
  }
}

/** The same canonical record and author are written atomically on creation.
 * The author stands alone so updates, restores and old clients need no new record fields.
 */
export function recordAuthorRef(record: DocumentReference, collectionName: SharedRecordCollection) {
  const parent = record.parent.parent;
  if (!parent || record.parent.id !== collectionName || !validPart(record.id)) throw Error("מזהה הרשומה אינו תקין");
  return doc(parent, "recordAuthors", collectionName + ":" + record.id);
}
export function recordAuthorPayload(authorUid: string, displayName: string, collectionName: SharedRecordCollection, recordId: string) {
  return { collection: collectionName, recordId, authorUid, displayName: shareDisplayName(displayName), recordedAt: serverTimestamp() };
}

export const sharedLocalVehicleId = (access: VehicleShareMember): string => "shared:" + access.id;
export const isSharedLocalVehicleId = (id: string): boolean => id.startsWith("shared:");
export function sharedRecordRef(db: Firestore, access: VehicleShareMember, name: SharedRecordCollection, id: string) {
  if (!validPart(id) || !SHARED_RECORD_COLLECTIONS.includes(name)) throw Error("מזהה הרשומה אינו תקין");
  return doc(sharedVehicleRef(db, access), name, id);
}
