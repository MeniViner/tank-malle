import { useCallback, useEffect, useRef, useState } from 'react';
import './drive-stop.css';
import { trackUsage } from '../lib/monitoring/usage';
import { useNavigate } from 'react-router-dom';
import { useData } from '../context/DataContext';
import { useVehicleData } from '../context/VehicleDataContext';
import { useAccountScope } from '../components/account/useAccountScope';
import { ScreenHeader } from '../components/AppHeader';
import { GroupRow } from '../components/DesignPrimitives';
import { BatteryIcon, CarIcon, ChevronEnd, GaugeIcon, PumpIcon, TagIcon, WrenchIcon } from '../components/icons';
import { isEv } from '../lib/vehicle/v3Fields';
import { addMonths } from '../lib/maintenance/model';
import { dayMonthShort, time } from '../lib/format';
import { carStopsAvailable, finishStop, parkedStops, type ParkedStop } from '../lib/native/parkedStops';

export function DriveStop() {
  const {activeVehicle,fillups,outbox,ready} = useData();
  const vehicle = useVehicleData();
  const {scope,vehicleId,uid} = vehicle;
  const navigate=useNavigate();
  const [drafts,setDrafts]=useState<{scope:string;items:ParkedStop[]}>({scope:'',items:[]});
  const [error,setError]=useState<{scope:string;message:string}|null>(null);
  const captureScope = useAccountScope(scope);
  const electric = isEv(activeVehicle);
  const titles = { fillup: electric ? 'טעינה' : 'תדלוק', expense: 'הוצאה', issue: 'תקלה' };
  const request = useRef(0);
  const seen=useRef('');
  useEffect(()=>{if (uid && vehicleId && seen.current!==scope) {seen.current=scope;trackUsage('parked_journal_opened');}},[scope,uid,vehicleId]);
  const refresh=useCallback(async()=>{
    const id = ++request.current;
    const current = captureScope();
    try {
      const items = await parkedStops(scope);
      if (current() && id === request.current) { setDrafts({scope,items}); setError(null); }
    } catch {
      if (current() && id === request.current) setError({scope,message:'לא הצלחנו לטעון את הסימונים מהרכב.'});
    }
  },[scope,captureScope]);
  useEffect(()=>{
    const update=()=>{if (!document.hidden) void refresh();};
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
  const remove=async(id:string)=>{
    const current = captureScope();
    try { await finishStop(scope,id); if (current()) await refresh(); }
    catch { if (current()) setError({scope,message:'הטיוטה עדיין שמורה במכשיר.'}); }
  };
  const tirePlan=vehicle.care.data.maintenancePlans.find(p=>p.active && p.job==='tires' && p.title==='בדיקת לחץ אוויר');
  return <main className="parked-entry pt-safe"><ScreenHeader title="רישום בעצירה" backLabel="חזרה" backIcon={<ChevronEnd size={22}/>} onBack={()=>navigate(-1)}/>
    <div className="parked-content">{ready && uid && activeVehicle ? <>
      <header className="parked-intro">
        <p className="parked-vehicle"><CarIcon size={17}/>{activeVehicle.nickname || [activeVehicle.make,activeVehicle.model].join(' ')}</p>
        <h2>מה תרצו לרשום?</h2>
        <p>סימנתם עצירה ב־<bdi>Android Auto</bdi>? כאן משלימים את הפרטים ביומן הרכב. אפשר גם להתחיל רישום חדש.</p>
      </header>
      {drafts.scope === scope && drafts.items.length > 0 && <section className="parked-drafts">
        <h3>סימונים מהרכב</h3>
        {drafts.items.map(s => <article key={s.id} className="parked-draft">
          <h4>{titles[s.kind]}{s.station ? ' · ' + s.station.name : ''}</h4>
          <p><bdi>{dayMonthShort(s.at)}</bdi> · <bdi>{time(s.at)}</bdi></p>
          {saved(s) ? <p>הרשומה כבר ביומן או ממתינה לסנכרון.</p> :
            <button type="button" className="parked-draft-open" onClick={() => open(s.kind,s)}>השלמת {titles[s.kind]}</button>}
          {!saved(s) && s.point && s.kind !== 'fillup' && <button type="button" className="tm-chip" onClick={() => open(s.kind,{...s,includePoint:true})}>השלמה עם מיקום בהערה</button>}
          <button type="button" className="parked-remove" onClick={() => void remove(s.id)}>הסרת הסימון</button>
        </article>)}
      </section>}
      <section className="parked-actions" aria-label="רישום חדש">
        <GroupRow icon={electric ? <BatteryIcon/> : <PumpIcon/>} title={electric ? 'טעינה חדשה' : 'תדלוק חדש'} ariaLabel={electric ? 'טעינה חדשה' : 'תדלוק חדש'}
          subtitle={electric ? 'חשמל שנוסף, עלות ומד מרחק' : 'סכום, ליטרים ומד מרחק'} onClick={() => open('fillup')} />
        <GroupRow icon={<TagIcon/>} title="רישום הוצאה" ariaLabel="רישום הוצאה" subtitle="למשל חניה, שטיפה או כביש אגרה" onClick={() => open('expense')}/>
        <GroupRow icon={<WrenchIcon/>} title="רישום תקלה" ariaLabel="רישום תקלה" subtitle="מה קרה ומה צריך לבדוק" onClick={() => open('issue')}/>
        {vehicle.care.loaded.includes('maintenancePlans') && <GroupRow icon={<GaugeIcon/>} title={tirePlan?'תזכורת לחץ האוויר שלי':'תזכורת חודשית ללחץ אוויר'}
          ariaLabel={tirePlan?'תזכורת לחץ האוויר שלי':'תזכורת חודשית ללחץ אוויר'} subtitle={tirePlan?'לפתיחת התאריך והפרטים':'בחירת מועד לבדיקה הבאה'} onClick={()=>tirePlan
          ? navigate('/vehicle/reminders/'+encodeURIComponent(tirePlan.id))
          : vehicle.edit({collection:'maintenancePlans',initialJob:'tires',planDefaults:{title:'בדיקת לחץ אוויר',job:'tires',
              dueDay:addMonths(vehicle.today,1),dueOdometer:null,intervalMonths:1,intervalKm:null}})}/>}
      </section>
    </> : <p role="status">{ready ? 'בחרו רכב כדי לרשום עצירה.' : 'טוענים את הרכב…'}</p>}
    {error?.scope === scope && <p role="alert">{error.message} <button onClick={()=>void refresh()}>ניסיון נוסף</button></p>}
    </div></main>;
}
