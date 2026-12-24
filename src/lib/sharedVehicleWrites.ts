import { doc, runTransaction, type Firestore, type Transaction } from "firebase/firestore";
import { FillupConflictError } from "./writesConditional";
import { fillupBaseMatches } from "./writesBase";
import { carePayloadMatches, careReplacementPatch } from "./maintenance/persistence";
import { recordAuthorPayload, recordAuthorRef, sharedVehicleRef, sharedRecordRef, SHARING_COLLECTIONS,
  type VehicleShareMember,type SharedRecordCollection } from "./vehicleSharing";
import type { OutboxPayload } from "./outbox";

const unavailable=()=>Error("נדרש חיבור פעיל והרשאה מאושרת לרכב המשותף. השינויים לא נשמרו.");
async function requireShare(db:Firestore, tx:Transaction, access:VehicleShareMember, current:()=>boolean){
  if(!current())throw unavailable();
  const member=await tx.get(doc(db,SHARING_COLLECTIONS.members,access.id));
  const vehicle=await tx.get(sharedVehicleRef(db,access));
  const data=member.data(),car=vehicle.data();
  if(!current()||!data||data.memberUid!==access.memberUid||data.ownerUid!==access.ownerUid
    ||data.vehicleId!==access.vehicleId||data.displayName!==access.displayName||!car||car.archived||car.deletionPending)throw unavailable();
  return vehicle.ref;
}
/** Guest writes intentionally wait for the server. No offline journal or
 * account-bound outbox is reused for a different owner's canonical data. */
export async function sharedCreateRecord(db:Firestore,access:VehicleShareMember,name:SharedRecordCollection,id:string,
  data:OutboxPayload,current:()=>boolean){
  await runTransaction(db,async tx=>{
    await requireShare(db,tx,access,current);
    const ref=sharedRecordRef(db,access,name,id),author=recordAuthorRef(ref,name);
    const before=await tx.get(ref),existingAuthor=await tx.get(author);
    if(!current())throw unavailable();
    if(before.exists()){
      const raw=before.data();
      const matches=name==="fillups"?fillupBaseMatches(data,raw):carePayloadMatches(data,raw);
      if(matches&&existingAuthor.data()?.authorUid===access.memberUid)return;
      throw new FillupConflictError(raw);
    }
    if(existingAuthor.exists())throw unavailable();
    tx.set(ref,data);tx.set(author,recordAuthorPayload(access.memberUid,access.displayName,name,id));
  });
}
export async function sharedUpdateRecord(db:Firestore,access:VehicleShareMember,name:SharedRecordCollection,id:string,
  data:OutboxPayload,before:OutboxPayload,current:()=>boolean){
  await runTransaction(db,async tx=>{
    await requireShare(db,tx,access,current);
    const ref=sharedRecordRef(db,access,name,id),server=await tx.get(ref);
    if(!current())throw unavailable();
    const raw=server.data();
    if(!raw)throw new FillupConflictError(null);
    const matches=name==="fillups"?fillupBaseMatches:carePayloadMatches;
    if(matches(data,raw))return;
    if(!matches(before,raw))throw new FillupConflictError(raw);
    tx.update(ref,name==="fillups"?data:careReplacementPatch(data,raw));
  });
}
export async function sharedUpdateVehicle(db:Firestore,access:VehicleShareMember,data:OutboxPayload,current:()=>boolean){
  await runTransaction(db,async tx=>{
    const ref=await requireShare(db,tx,access,current);
    if(!current())throw unavailable();
    tx.update(ref,data);
  });
}
