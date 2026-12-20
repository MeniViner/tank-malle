import {useCallback, useEffect, useRef, useState} from 'react';
import {loadParkingLocationCatalog,matchParkingLocation,type ParkingLocationMatch} from '../../lib/maintenance/parkingLocation';

type State = 'idle'|'running'|'found'|'city'|'place'|'no-match'|'unavailable';
const messages: Partial<Record<State,string>> = {
  running:'מזהים מיקום במכשיר…', found:'נמצאו עיר וחניון במפה. בדקו שהם נכונים.',
  city:'זוהתה עיר בלבד. אפשר להזין את שם החניון.', place:'זוהה חניון בלבד. אפשר להזין את העיר.',
  'no-match':'אין זיהוי בטוח במיקום הזה. אפשר למלא ידנית.', unavailable:'המיקום לא זמין. אפשר למלא ידנית.',
};

export function ParkingLocationControl({auto,onMatch}: {auto:boolean;onMatch:(match:ParkingLocationMatch)=>void}) {
  const [state,setState]=useState<State>('idle');
  const mounted=useRef(false), attempt=useRef(0);
  const locate=useCallback(async()=>{
    const run=++attempt.current;
    const active=()=>mounted.current&&attempt.current===run;
    if(!navigator.geolocation){setState('unavailable');return;}
    setState('running');
    try {
      const [catalog,position]=await Promise.all([loadParkingLocationCatalog(),new Promise<GeolocationPosition>((resolve,reject)=>{
        navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,maximumAge:0,timeout:9000});
      })]);
      if(!active())return;
      if(!Number.isFinite(position.timestamp)||Math.abs(Date.now()-position.timestamp)>45_000){setState('unavailable');return;}
      const match=matchParkingLocation(catalog,position.coords);
      onMatch(match);
      setState(match.city&&match.place?'found':match.city?'city':match.place?'place':'no-match');
    } catch {if(active())setState('unavailable');}
  },[onMatch]);
  useEffect(()=>{
    let current=true; mounted.current=true;
    if(auto) void navigator.permissions?.query({name:'geolocation'}).then(permission=>{
      if(current&&permission.state==='granted'&&attempt.current===0)void locate();
    }).catch(()=>{});
    return ()=>{current=false;mounted.current=false;};
  },[auto,locate]);
  return <div className="care-parking-location" data-testid="parking-location">
    <button type="button" className="care-parking-location-button" onClick={()=>void locate()} disabled={state==='running'}>מילוי מהמיקום שלי</button>
    <a href="https://www.openstreetmap.org/copyright" rel="noreferrer" target="_blank" lang="en" dir="ltr">© OpenStreetMap contributors</a>
    {messages[state]?<p role="status" className="care-quiet-note" data-testid="parking-location-feedback">{messages[state]}</p>:null}
  </div>;
}
