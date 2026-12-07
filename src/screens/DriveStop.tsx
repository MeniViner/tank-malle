import { useCallback, useEffect, useRef, useState } from 'react';
import './drive-stop.css';
import { trackUsage } from '../lib/monitoring/usage';
import { useNavigate } from 'react-router-dom';
import { useData } from '../context/DataContext';
import { useVehicleData } from '../context/VehicleDataContext';
import { ScreenHeader } from '../components/AppHeader';
import { GroupRow } from '../components/DesignPrimitives';
import { CarIcon, ChevronEnd, GaugeIcon, PumpIcon, TagIcon, WrenchIcon } from '../components/icons';
import { Button } from '../components/Button';
import { addMonths } from '../lib/maintenance/model';
import { dayMonthShort, time } from '../lib/format';
import { carStopsAvailable, finishStop, parkedStops, type ParkedStop } from '../lib/native/parkedStops';

const titles = {fillup:'תדלוק',expense:'הוצאה',issue:'תקלה'};
export function DriveStop() {
  const {activeVehicle,fillups,outbox,ready} = useData();
  const vehicle = useVehicleData();
  const {scope,vehicleId,uid} = vehicle;
  const navigate=useNavigate();
  const [drafts,setDrafts]=useState<{scope:string;items:ParkedStop[]}>({scope:'',items:[]});
  const [error,setError]=useState('');
  const seen=useRef('');
  useEffect(()=>{if (uid && vehicleId && seen.current!==scope) {seen.current=scope;trackUsage('parked_journal_opened');}},[scope,uid,vehicleId]);
  const refresh=useCallback(async()=>{
    const items=await parkedStops(scope);
    setDrafts({scope,items}); setError('');
  },[scope]);
  useEffect(()=>{
    const update=()=>{if (!document.hidden) void refresh().catch(()=>setError('קריאת העצירות נכשלה. אפשר לנסות שוב.'));};
    update(); window.addEventListener('focus',update); window.addEventListener('parked-stops-changed',update);
    const timer=carStopsAvailable()?window.setInterval(update,15000):undefined;
    return ()=>{clearInterval(timer);window.removeEventListener('focus',update);window.removeEventListener('parked-stops-changed',update);};
  },[refresh]);
  const open=(kind:ParkedStop['kind'],stop?:ParkedStop)=>{
    if (kind==='fillup') navigate('/fillup/new?parked=1',{state:stop?{scope,stop}:null});
    else vehicle.edit({collection:kind==='issue'?'vehicleIssues':'vehicleExpenses',stop});
  };
  const saved=(s:ParkedStop)=>outbox.some(o=>o.vehicleId===vehicleId&&o.docId==='stop-'+s.id) ||
    (s.kind==='fillup'?fillups:s.kind==='issue'?vehicle.extra.vehicleIssues:vehicle.care.data.vehicleExpenses).some(r=>r.id==='stop-'+s.id);
  const remove=async(id:string)=>{try{await finishStop(scope,id);await refresh();}catch{setError('הטיוטה עדיין שמורה במכשיר.');}};
  const tirePlan=vehicle.care.data.maintenancePlans.find(p=>p.active && p.job==='tires' && p.title==='בדיקת לחץ אוויר');
  return <main className="parked-entry pt-safe"><ScreenHeader title="רישום בעצירה" backLabel="חזרה" backIcon={<ChevronEnd size={22}/>} onBack={()=>navigate(-1)}/>
    <div className="parked-content">{ready && uid && activeVehicle ? <>
      <p className="parked-vehicle"><CarIcon size={18}/>{activeVehicle.nickname || [activeVehicle.make,activeVehicle.model].join(' ')}</p>
      {drafts.scope===scope && drafts.items.map(s=><section className="tm-card p-4" key={s.id}>
        <h2>{titles[s.kind]} · {dayMonthShort(s.at)} · {time(s.at)}</h2>
        {s.station && <p>{s.station.name}</p>}
        {saved(s)?<p>הרשומה כבר ביומן או ממתינה לסנכרון.</p>:<Button onClick={()=>open(s.kind,s)}>השלמת {titles[s.kind]}</Button>}
        {!saved(s) && s.point && s.kind !== 'fillup' && <button type="button" className="tm-chip"
          onClick={()=>open(s.kind,{...s,includePoint:true})}>השלמה עם מיקום בהערה</button>}
        <button type="button" className="tm-chip" onClick={()=>void remove(s.id)}>הסרת הסימון</button>
      </section>)}
      <div className="parked-actions">
        <Button full onClick={()=>open('fillup')}><PumpIcon size={21}/>תדלוק חדש</Button>
        <GroupRow icon={<TagIcon/>} title="רישום הוצאה" onClick={()=>open('expense')}/>
        <GroupRow icon={<WrenchIcon/>} title="רישום תקלה" onClick={()=>open('issue')}/>
        {vehicle.care.loaded.includes('maintenancePlans') && <GroupRow icon={<GaugeIcon/>} title={tirePlan?'תזכורת לחץ האוויר שלי':'תזכורת חודשית ללחץ אוויר'} onClick={()=>tirePlan
          ? navigate('/vehicle/reminders/'+encodeURIComponent(tirePlan.id))
          : vehicle.edit({collection:'maintenancePlans',initialJob:'tires',planDefaults:{title:'בדיקת לחץ אוויר',job:'tires',
              dueDay:addMonths(vehicle.today,1),dueOdometer:null,intervalMonths:1,intervalKm:null}})}/>}
      </div>
    </>:<p>יש לבחור רכב כדי לרשום עצירה.</p>}
    {error && <p role="alert">{error} <button onClick={()=>void refresh().catch(()=>{})}>ניסיון נוסף</button></p>}
    </div></main>;
}
