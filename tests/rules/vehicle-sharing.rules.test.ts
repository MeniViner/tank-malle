import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch, type Firestore } from 'firebase/firestore';

import { anonymizeSharedAuthors, decodeRecordAuthor, leaveAllSharedVehicles } from "../../src/lib/vehicleSharing";
vi.mock("../../src/lib/firebase", () => ({ db: {} }));
import { accountDataDeletionSteps } from "../../src/lib/accountDeletion";

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await initializeTestEnvironment({projectId:'demo-family-vehicle-sharing', firestore: {
    host:'127.0.0.1',port:Number(process.env.RULES_FIRESTORE_PORT ?? 8080),rules:readFileSync('firestore.rules','utf8'),
  }});
},60000);
afterAll(async () => { await env?.cleanup(); });
const owner=()=>env.authenticatedContext('owner',{email:'owner@example.com',email_verified:true}).firestore();
const member=()=>env.authenticatedContext('member',{email:'Family@EXAMPLE.com',email_verified:true}).firestore();
const outsider=()=>env.authenticatedContext('outsider',{email:'other@example.com',email_verified:true}).firestore();
const unverified=()=>env.authenticatedContext('unverified',{email:'family@example.com',email_verified:false}).firestore();
const car=(db:Firestore,id='car')=>doc(db,'users','owner','vehicles',id);
const inv=(db:Firestore,id='link')=>doc(db,'vehicleShareInvites',id);
const req=(db:Firestore,uid='member')=>doc(db,'vehicleShareRequests','owner:car:'+uid);
const grant=(db:Firestore,uid='member')=>doc(db,'vehicleShareMembers','owner:car:'+uid);
const fill=(db:Firestore,id='f')=>doc(car(db),'fillups',id);
const auth=(db:Firestore,id='f')=>doc(car(db),'recordAuthors','fillups:'+id);
const vehicle={make:'Hyundai',model:'i20',fuelType:'95',archived:false,priceAdjustment:0};
const refuel={date:Timestamp.now(),odometer:100000,liters:30,pricePerLiter:7,totalCost:210,isFullTank:true};
const invitation=(kind='link',email='',vehicleId='car')=>({ownerUid:'owner',vehicleId,kind,email,createdAt:serverTimestamp(),expiresAt:Timestamp.fromMillis(Date.now()+86400000)});
const request=(uid='member',inviteId='link')=>({ownerUid:'owner',vehicleId:'car',requesterUid:uid,displayName:'Avi',inviteId,requestedAt:serverTimestamp()});
const membership=(uid='member')=>({ownerUid:'owner',vehicleId:'car',memberUid:uid,displayName:'Avi',approvedAt:serverTimestamp()});
beforeEach(async()=>{
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore();
    for(const uid of ['owner','member','outsider','unverified']) await setDoc(doc(db,'users',uid),{displayName:uid,settings:{}});
    await setDoc(car(db),vehicle);
    await setDoc(car(db,'private'),vehicle);
    await setDoc(fill(db,'legacy'),refuel);
  });
});
async function approve(){
  await assertSucceeds(setDoc(inv(owner()),invitation()));
  await assertSucceeds(setDoc(req(member()),request()));
  const db=owner(),batch=writeBatch(db);batch.set(grant(db),membership());batch.delete(req(db));
  await assertSucceeds(batch.commit());
}
describe('family vehicle sharing',()=>{
  it('link possession only permits a request; cannot self-approve or read private data',async()=>{
    await assertSucceeds(setDoc(inv(owner()),invitation()));
    await assertSucceeds(getDoc(inv(member())));
    await assertFails(getDocs(collection(member(),'vehicleShareInvites')));
    await assertSucceeds(setDoc(req(member()),request()));
    await assertFails(getDoc(car(member())));
    await assertFails(getDoc(fill(member(),'legacy')));
    await assertFails(setDoc(grant(member()),membership()));
    await assertFails(setDoc(grant(owner()),membership())); // must consume request
    await assertFails(setDoc(req(outsider(),'outsider'),request('outsider','unknown')));
  });
  it('verified email invitation is only discoverable and usable by the matching identity',async()=>{
    await assertSucceeds(setDoc(inv(owner(),'email'),invitation('email','family@example.com')));
    await assertSucceeds(getDoc(inv(member(),'email')));
    await assertSucceeds(getDocs(query(collection(member(),'vehicleShareInvites'),where('email','==','family@example.com'))));
    await assertFails(getDoc(inv(outsider(),'email')));
    await assertFails(getDoc(inv(unverified(),'email')));
    await assertFails(setDoc(req(outsider(),'outsider'),request('outsider','email')));
    await assertFails(setDoc(req(unverified(),'unverified'),request('unverified','email')));
    await assertSucceeds(setDoc(req(member()),request('member','email')));
  });
  it('owner approval permits only the specific existing vehicle and its records, not other vehicles or profile',async()=>{
    await approve();
    await assertSucceeds(getDocs(query(collection(member(),'vehicleShareMembers'),where('memberUid','==','member'))));
    await assertSucceeds(getDocs(query(collection(owner(),'vehicleShareMembers'),where('ownerUid','==','owner'))));
    await assertFails(getDocs(collection(outsider(),'vehicleShareMembers')));
    await assertSucceeds(getDoc(car(member())));
    await assertSucceeds(getDocs(collection(car(member()),'fillups')));
    await assertFails(getDoc(car(member(),'private')));
    await assertFails(getDocs(collection(member(),'users','owner','vehicles')));
    await assertFails(getDoc(doc(member(),'users','owner')));
    await assertFails(getDocs(collection(member(),'users','owner','personalPriceRules')));
    await assertFails(getDocs(collection(car(member()),'notificationStates')));
    await assertSucceeds(updateDoc(car(member()),{nickname:'Family'}));
    await assertFails(updateDoc(car(member()),{archived:true}));
    await assertFails(updateDoc(car(member()),{deletionPending:true}));
    await assertFails(deleteDoc(car(member())));
  });
  it('requires atomic authentic attribution on member creates, permits versioned editing, preserves history after revoke',async()=>{
    await approve();
    const m=member();
    await assertFails(setDoc(fill(m),{...refuel,version:1,writeId:'member.1'}));
    const invalid=writeBatch(m);invalid.set(fill(m),{...refuel,version:1,writeId:'member.1'});
    invalid.set(auth(m),{collection:'fillups',recordId:'f',authorUid:'owner',displayName:'Avi',recordedAt:serverTimestamp()});
    await assertFails(invalid.commit());
    const batch=writeBatch(m);batch.set(fill(m),{...refuel,version:1,writeId:'member.1'});
    batch.set(auth(m),{collection:'fillups',recordId:'f',authorUid:'member',displayName:'Avi',recordedAt:serverTimestamp()});
    await assertSucceeds(batch.commit());
    await assertSucceeds(updateDoc(fill(m),{odometer:100100,version:2,writeId:'member.2'}));
    await assertFails(updateDoc(fill(m),{odometer:100200,version:2,writeId:'member.3'}));
    await assertFails(updateDoc(auth(m),{displayName:'Someone'}));
    await assertFails(deleteDoc(auth(m)));
    await assertFails(deleteDoc(fill(m)));
    await assertSucceeds(deleteDoc(grant(owner())));
    await assertFails(getDoc(fill(m)));
    await assertFails(updateDoc(fill(m),{odometer:100200,version:3,writeId:'member.3'}));
    await assertSucceeds(getDoc(fill(owner())));
    await assertSucceeds(getDoc(auth(owner())));
    await assertFails(setDoc(grant(owner()),membership())); // consumed request cannot resurrect access
  });
  it('allows multiple approved guests to edit canonical records without changing creator and denies access when account deletion starts',async()=>{
    await approve();
    // The same link may create another request, but only the owner approves it.
    await assertSucceeds(setDoc(req(outsider(),'outsider'),request('outsider')));
    const o=owner(),approveSecond=writeBatch(o);
    approveSecond.set(grant(o,'outsider'),membership('outsider'));approveSecond.delete(req(o,'outsider'));
    await assertSucceeds(approveSecond.commit());
    const m=member(),expense=doc(car(m),'vehicleExpenses','parking');
    const creator=doc(car(m),'recordAuthors','vehicleExpenses:parking');
    const batch=writeBatch(m);
    batch.set(expense,{schemaVersion:1,version:1,day:'2026-12-24',category:'parking',title:'Parking',costAgorot:1000,notes:''});
    batch.set(creator,{collection:'vehicleExpenses',recordId:'parking',authorUid:'member',displayName:'Avi',recordedAt:serverTimestamp()});
    await assertSucceeds(batch.commit());
    const second=outsider();
    await assertSucceeds(updateDoc(doc(car(second),'vehicleExpenses','parking'),{costAgorot:1500,version:2}));
    await assertFails(updateDoc(doc(car(second),'recordAuthors','vehicleExpenses:parking'),{authorUid:'outsider'}));
    await env.withSecurityRulesDisabled(async ctx=>{await updateDoc(doc(ctx.firestore(),'users','member'),{deletionPending:true});});
    await assertFails(getDoc(expense));
    await assertFails(updateDoc(expense,{costAgorot:1600,version:3}));
    await assertSucceeds(getDoc(doc(car(second),'vehicleExpenses','parking')));
    await assertSucceeds(deleteDoc(grant(member()))); // account can revoke its own membership
    await assertSucceeds(getDoc(doc(car(o),'recordAuthors','vehicleExpenses:parking')));
  });
  it('erases the deleting guest’s attribution even after revoke, preserving original records and other authors',async()=>{
    await approve();
    const m=member(),o=owner();
    const batch=writeBatch(m);
    batch.set(fill(m),{...refuel,version:1,writeId:'member.1'});
    batch.set(auth(m),{collection:'fillups',recordId:'f',authorUid:'member',displayName:'Avi',recordedAt:serverTimestamp()});
    await assertSucceeds(batch.commit());
    const original=(await getDoc(fill(o))).data();
    const authorBefore=(await getDoc(auth(o))).data();
    // Force another page and include old, already-revoked cars. The guest
    // must not gain permission to read their record payloads during erasure.
    await env.withSecurityRulesDisabled(async ctx=>{
      const db=ctx.firestore();
      for(let i=0;i<12;i++){
        const id='past'+i;
        await setDoc(doc(db,'users','owner','vehicles','private','recordAuthors','fillups:'+id),
          {collection:'fillups',recordId:id,authorUid:'member',displayName:'Avi',recordedAt:Timestamp.now()});
      }
      await setDoc(auth(db,'legacy'),{collection:'fillups',recordId:'legacy',authorUid:'owner',displayName:'Meni',recordedAt:Timestamp.now()});
    });
    await assertSucceeds(setDoc(inv(o,'email'),invitation('email','family@example.com')));
    await assertSucceeds(setDoc(inv(o,'other-email'),invitation('email','other@example.com')));
    const allOwn=query(collectionGroup(m,'recordAuthors'),where('authorUid','==','member'),limit(10));
    await assertFails(getDocs(allOwn));
    await assertFails(updateDoc(auth(m),{authorUid:null,displayName:''}));
    await assertFails(deleteDoc(inv(m,'email')));
    await assertSucceeds(deleteDoc(grant(o)));
    const steps=accountDataDeletionSteps(m,'member','Family@EXAMPLE.com');
    await steps[0].run();
    await assertSucceeds(getDocs(allOwn));
    await assertFails(getDocs(query(collectionGroup(m,'recordAuthors'),limit(10))));
    await assertFails(getDocs(query(collectionGroup(m,'recordAuthors'),where('authorUid','==','owner'),limit(10))));
    await assertFails(getDoc(auth(m)));
    await assertFails(getDoc(fill(m)));
    await assertFails(updateDoc(fill(m),{odometer:100001,version:2,writeId:'changed'}));
    await assertFails(updateDoc(auth(m,'legacy'),{authorUid:null,displayName:''}));
    await assertFails(updateDoc(auth(m),{authorUid:null,displayName:'Someone'}));
    await assertFails(updateDoc(auth(m),{authorUid:null,displayName:'',recordId:'other'}));
    await assertFails(updateDoc(auth(m),{authorUid:null,displayName:'',recordedAt:serverTimestamp()}));
    // Correct deletion step, followed by an idempotent retry.
    await steps.find(step=>step.label==='sharing-attribution')!.run();
    await anonymizeSharedAuthors(m,'member');
    expect((await getDocs(allOwn)).empty).toBe(true);
    expect((await getDoc(fill(o))).data()).toEqual(original);
    const anonymized=(await getDoc(auth(o))).data()!;
    expect(anonymized).toEqual({...authorBefore,authorUid:null,displayName:''});
    expect(decodeRecordAuthor('fillups:f',anonymized)?.displayName).toBe('משתמש שנמחק');
    expect((await getDoc(auth(o,'legacy'))).data()?.displayName).toBe('Meni');
    await assertFails(updateDoc(auth(o),{authorUid:'owner',displayName:'Meni'}));
    await steps.find(step=>step.label==='sharing')!.run();
    await leaveAllSharedVehicles(m,'member','family@example.com');
    expect((await getDocs(query(collection(o,'vehicleShareInvites'),where('ownerUid','==','owner')))).docs.map(row=>row.id)).not.toContain('email');
    expect((await getDoc(inv(o,'other-email'))).exists()).toBe(true);
    expect((await getDoc(inv(o,'link'))).exists()).toBe(true);
    await assertFails(deleteDoc(inv(m,'other-email')));
    await assertSucceeds(deleteDoc(doc(m,'users','member')));
    await assertFails(getDocs(allOwn));
  });
  it('rejects expired/revoked links and prevents reads while deleting a vehicle or account',async()=>{
    await assertFails(setDoc(inv(owner(),'expired'),{...invitation(),expiresAt:Timestamp.fromMillis(Date.now()-1000)}));
    await assertSucceeds(setDoc(inv(owner()),invitation()));
    await assertSucceeds(deleteDoc(inv(owner())));
    await assertFails(setDoc(req(member()),request()));
    await approve();
    await env.withSecurityRulesDisabled(async ctx=>{await updateDoc(car(ctx.firestore()),{deletionPending:true,archived:true});});
    await assertFails(getDoc(car(member())));
    await assertFails(getDocs(collection(car(member()),'fillups')));
  });
  it('permits separate owner record authors and prevents historical spoofing',async()=>{
    const o=owner(),batch=writeBatch(o);batch.set(fill(o),refuel);
    batch.set(auth(o),{collection:'fillups',recordId:'f',authorUid:'owner',displayName:'Meni',recordedAt:serverTimestamp()});
    await assertSucceeds(batch.commit());
    await assertFails(setDoc(auth(o,'legacy'),{collection:'fillups',recordId:'legacy',authorUid:'owner',displayName:'Meni',recordedAt:serverTimestamp()}));
    await assertFails(deleteDoc(auth(o)));
  });
});
