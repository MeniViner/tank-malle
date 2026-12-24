import { useEffect, useState } from "react";
import { collection, onSnapshot, query, where, type DocumentData, type Firestore, type Unsubscribe } from "firebase/firestore";
import { decodeShareMember, SHARING_COLLECTIONS, sharedVehicleRef, type VehicleShareMember } from "../lib/vehicleSharing";

export interface SharedVehicleSource { access: VehicleShareMember; raw: DocumentData }
const EMPTY: SharedVehicleSource[]=[];
const initial={uid:"",rows:EMPTY,ready:false,grantIds:[] as string[],pendingIds:[] as string[]};
/** A guest catalog is never hydrated from a persistent cache; revocation and
 * permission failures invalidate the canonical source, including on offline.
 */
export function useSharedVehicleCatalog(db: Firestore, uid: string|null) {
  const [state,setState]=useState(initial);
  useEffect(()=>{
    if(!uid)return;
    let current=true,parent:Unsubscribe|undefined;
    const children=new Map<string,{access:VehicleShareMember;off:Unsubscribe;token:object}>();
    const rows=new Map<string,SharedVehicleSource>();
    let ready=false;
    const grantIds=new Set<string>(),pendingIds=new Set<string>();
    const publish=()=>{if(current)setState({uid,rows:[...rows.values()],ready,grantIds:[...grantIds],pendingIds:[...pendingIds].map(id=>"shared:"+id)});};
    const remove=(id:string)=>{children.get(id)?.off();children.delete(id);rows.delete(id);pendingIds.delete(id);};
    const clear=()=>{for(const id of [...children.keys()])remove(id);ready=false;grantIds.clear();publish();};
    const down=()=>{parent?.();parent=undefined;clear();};
    const start=()=>{
      parent?.();
      if(!navigator.onLine){clear();return;}
      parent=onSnapshot(query(collection(db,SHARING_COLLECTIONS.members),where("memberUid","==",uid)),{includeMetadataChanges:true},snapshot=>{
        if(!current)return;
        if(snapshot.metadata.fromCache||!navigator.onLine){clear();return;}
        if(snapshot.metadata.hasPendingWrites)return;
        const grants=snapshot.docs.flatMap(item=>{const access=decodeShareMember(item.id,item.data());return access?.memberUid===uid?[access]:[];});
        const ids=new Set(grants.map(grant=>grant.id));
        ready=true;grantIds.clear();for(const id of ids)grantIds.add("shared:"+id);
        for(const id of [...children.keys()])if(!ids.has(id))remove(id);
        for(const access of grants){
          if(children.has(access.id))continue;
          const token={};pendingIds.add(access.id);
          const off=onSnapshot(sharedVehicleRef(db,access),{includeMetadataChanges:true},car=>{
            if(!current||children.get(access.id)?.token!==token)return;
            if(car.metadata.hasPendingWrites)return;
            if(!car.metadata.fromCache)pendingIds.delete(access.id);
            const raw=car.exists()&&!car.metadata.fromCache&&!car.metadata.hasPendingWrites&&navigator.onLine?car.data():null;
            if(!raw||raw.archived===true||raw.deletionPending===true)rows.delete(access.id);else rows.set(access.id,{access,raw});
            publish();
          },()=>{if(current&&children.get(access.id)?.token===token){rows.delete(access.id);pendingIds.delete(access.id);publish();}});
          children.set(access.id,{access,off,token});
        }
        publish();
      },clear);
    };
    window.addEventListener("offline",down);
    window.addEventListener("online",start);
    start();
    return()=>{current=false;down();window.removeEventListener("offline",down);window.removeEventListener("online",start);};
  },[db,uid]);
  return state.uid===uid?state:initial;
}
