import { maintenanceAlerts } from "../lib/vehicle/maintenanceAlerts";
/* oxlint-disable react/only-export-components -- A context provider and its consumer hook share the same private context. */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { collection, onSnapshot, type QuerySnapshot, type DocumentData } from 'firebase/firestore';
import { decodeRecordAuthor, type RecordAuthor } from "../lib/vehicleSharing";
import { db } from '../lib/firebase';
import { subscribeResilient } from '../lib/subscribeResilient';
import { useAuth } from './AuthContext';
import { useData } from './DataContext';
import { useMaintenance } from '../hooks/useMaintenance';
import { CARE_COLLECTIONS, localDay, validCareRecord, type CareData, type Job, type VehicleExpense, type MaintenancePlan } from '../lib/maintenance/model';
import { EXTRA_COLLECTIONS, decodeVehicleRecord, validVehicleRecord, type NotificationState, type VehicleCollection, type VehicleRecord } from '../lib/vehicle/model';
import { advanceNotificationBaseline, notificationBaseline } from '../lib/vehicle/notificationBaseline';
import { emptyExtraSources, recordExtraSourceError, type ExtraSourceState } from '../lib/vehicle/sourceState';
import { buildLedger, currentMileage, mileageEvidence, periodSummary, reminderRows } from '../lib/vehicle/derived';
import type { PlanDefaults } from '../lib/maintenance/nextReminder';
import { notificationPreferences } from '../lib/vehicle/notificationPreferences';

const EMPTY_DEMO_CARE: Readonly<Record<string, unknown[]>> = Object.freeze({});

export interface EditingRecord {
  stop?: import('../lib/native/parkedStops').ParkedStop;
  collection: VehicleCollection; record?: VehicleRecord; completePlan?: MaintenancePlan; initialJob?: Job; initialExpense?: VehicleExpense['category']; odometerIntent?: 'current';
  /** A new reminder prefilled from the service just saved. */
  planDefaults?: PlanDefaults;
  /** Right after a service: ask whether to set a reminder for the next one (with these defaults). */
  offerPlan?: PlanDefaults;
}
function useVehicleSources() {
  const {user}=useAuth();const data=useData();const uid=user?.uid??'',vehicleId=data.activeVehicle?.id??'';const scope=`${uid}/${vehicleId}`;const guest=data.activeVehicle?.sharedAccess;const ownerUid=guest?.ownerUid??uid,canonicalId=guest?.vehicleId??vehicleId;
  // Demo mode: the sample's records stand in for the account's (nothing is read from or written to Firestore).
  const demoCare = data.demo ? data.demoCare ?? EMPTY_DEMO_CARE : null;
  const accountCare=useMaintenance(ownerUid,demoCare?'':canonicalId,!!guest);
  const care=useMemo(()=>demoCare?{scope,data:Object.fromEntries(CARE_COLLECTIONS.map(name=>[name,(demoCare[name]??[]).filter(row=>validCareRecord(name,row))])) as unknown as CareData,loaded:[...CARE_COLLECTIONS] as string[],cached:[] as string[],errors:[] as string[],malformed:0,loading:false}:accountCare,[demoCare,accountCare,scope]);
  const notificationLifetime=useMemo(()=>({uid,vehicleId}),[uid,vehicleId]);
  const [extra,setExtra]=useState<ExtraSourceState>(emptyExtraSources);
  const [clockTime,setNow]=useState(()=>Date.now());
  // A price read can arrive between minute ticks.
  const now = Math.max(clockTime, data.priceSnapshotAt ?? 0);
  const today=localDay(new Date(now));
  useEffect(()=>{const resume=()=>setNow(Date.now());window.addEventListener('focus',resume);document.addEventListener('visibilitychange',resume);const timer=setInterval(resume,60000);return()=>{clearInterval(timer);window.removeEventListener('focus',resume);document.removeEventListener('visibilitychange',resume);};},[]);
  useEffect(()=>{if(!uid||!vehicleId||data.demo)return;let current=true;const invalid=new Map<string,number>();
    const empty=emptyExtraSources(scope);
    const off=EXTRA_COLLECTIONS.filter(name=>!guest||name!=='notificationStates').map(name=>subscribeResilient<QuerySnapshot<DocumentData>>((next,error)=>onSnapshot(collection(db,'users',ownerUid,'vehicles',canonicalId,name),{includeMetadataChanges:true},next,error),snap=>{
      if(guest&&(snap.metadata.fromCache||snap.metadata.hasPendingWrites)){setExtra(old=>({...old,data:{...old.data,[name]:[]},loaded:old.loaded.filter(n=>n!==name)}));return;}
      const rows=snap.docs.map(d=>decodeVehicleRecord(name,{...d.data(),id:d.id}));const valid=rows.filter(r=>validVehicleRecord(name,r));invalid.set(name,rows.length-valid.length);
      setExtra(old=>{const prev=old.scope===scope?old:empty;return {...prev,data:{...prev.data,[name]:valid},loaded:[...new Set([...prev.loaded,name,...(guest?['notificationStates']:[])])],cached:[...prev.cached.filter(n=>n!==name),...(snap.metadata.fromCache?[name]:[])],errors:prev.errors.filter(n=>n!==name),malformed:[...invalid.values()].reduce((a,b)=>a+b,0),
        ...(name==='notificationStates'?{notificationSnapshot:advanceNotificationBaseline(prev.notificationSnapshot,notificationLifetime,valid as NotificationState[],snap.docs.map(d=>d.id),!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites)}:{})};});
    },{isCurrent:()=>current,label:name,onError:()=>setExtra(old=>{const next=recordExtraSourceError(old,scope,name);return guest?{...next,data:{...next.data,[name]:[]}}:next;})}));
    return()=>{current=false;off.forEach(fn=>fn());};
  },[uid,vehicleId,scope,notificationLifetime,data.demo,guest,ownerUid,canonicalId]);
  const scoped=useMemo(()=>demoCare?{...emptyExtraSources(scope),data:{...emptyExtraSources(scope).data,...Object.fromEntries(EXTRA_COLLECTIONS.map(name=>[name,(demoCare[name]??[]) as VehicleRecord[]]))},loaded:[...EXTRA_COLLECTIONS] as string[]}:extra.scope===scope?extra:emptyExtraSources(scope),[demoCare,extra,scope]);
  const mileage=useMemo(()=>mileageEvidence(data.fillups,data.observations,care.data),[data.fillups,data.observations,care.data]);
  const [authorState,setAuthorState]=useState<{scope:string;authors:ReadonlyMap<string,RecordAuthor>}|null>(null);
  useEffect(()=>{
    if(!uid||!vehicleId||data.demo)return;
    let current=true;
    const off=onSnapshot(collection(db,'users',ownerUid,'vehicles',canonicalId,'recordAuthors'),{includeMetadataChanges:true},snapshot=>{
      if(!current)return;
      if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites){if(guest)setAuthorState(null);return;}
      const authors=new Map<string,RecordAuthor>();
      for(const row of snapshot.docs){const author=decodeRecordAuthor(row.id,row.data());if(author)authors.set(author.collection+'/'+author.recordId,author);}
      setAuthorState({scope,authors});
    },()=>{if(current)setAuthorState(null);});
    return()=>{current=false;off();};
  },[uid,vehicleId,scope,data.demo,guest,ownerUid,canonicalId]);
  const ledger=useMemo(()=>buildLedger(data.fillups,data.observations,care.data,scoped.data).map(row=>{
    const author=authorState?.scope===scope?authorState.authors.get(row.key):undefined;
    return author?{...row,creatorName:author.displayName}:row;
  }),[data.fillups,data.observations,care.data,scoped.data,authorState,scope]);
  const incomplete=care.loading||care.cached.length>0||care.errors.length>0||care.malformed>0||scoped.loaded.length<2||scoped.cached.length>0||scoped.errors.length>0||scoped.malformed>0||data.loadingFillups||data.fillupsFromCache||!!data.fillupsError||data.malformedFillups.length>0||data.observationsStatus!=='ready'||data.outbox.some(op=>op.vehicleId===vehicleId);
  const notifications=useMemo(()=>notificationPreferences(data.settings),[data.settings]);
  const reminders=useMemo(()=>reminderRows(care.data,mileage,today,{days:notifications.leadDays,km:notifications.leadKm}),[care.data,mileage,today,notifications.leadDays,notifications.leadKm]);
  const maintenance=useMemo(()=>maintenanceAlerts(reminders,mileage,today,notifications),[reminders,mileage,today,notifications]);
  const current=currentMileage(mileage,today);
  const month=periodSummary(ledger,mileage,today.slice(0,7)+'-01',today,incomplete);
  const notificationBase=(note:{id:string;occurrence:string})=>notificationBaseline(notificationLifetime,scoped.notificationSnapshot,scoped.errors.includes('notificationStates'),note);
  return {uid,vehicleId,scope,today,now,care,extra:scoped.data,extraErrors:scoped.errors,notificationBase,incomplete,mileage,currentMileage:current,ledger,reminders,maintenance,month,notifications};
}
type State=ReturnType<typeof useVehicleSources>&{editing:EditingRecord|null;edit:(next:EditingRecord|null)=>void};
const Context=createContext<State|null>(null);
export function VehicleDataProvider({children}:{children:ReactNode}) {
  const state=useVehicleSources();const [editor,setEditor]=useState<{scope:string;value:EditingRecord|null}>({scope:'',value:null});
  const editing=editor.scope===state.scope?editor.value:null;
  return <Context.Provider value={{...state,editing,edit:value=>setEditor({scope:state.scope,value})}}>{children}</Context.Provider>;
}
export function useVehicleData():State {const context=useContext(Context);if(!context)throw new Error('VehicleDataProvider is required');return context;}
