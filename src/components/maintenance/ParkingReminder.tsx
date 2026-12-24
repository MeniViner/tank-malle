import { useEffect, useState } from 'react';
import { Button } from '../Button';
import { Field } from '../Field';
import { Sheet } from '../Sheet';
import { CalendarIcon, CheckIcon } from '../icons';
import './parking-reminder.css';
import { useToast } from '../../context/ToastContext';
import { downloadTextFile } from '../../lib/downloadFile';
import { nativeBuild } from '../../lib/native/platform';
import { parkingReminderCalendar, parkingReminderKey, parkingReminderTime, parseParkingReminder, type ParkingReminder, type ParkingReminderChoice } from '../../lib/maintenance/parkingReminder';

const title = 'זמן לסיים את החניה';
const activeLabel = nativeBuild ? 'כשהאפליקציה פתוחה' : 'כשהאתר פתוח';
const closedLabel = nativeBuild ? 'כשהאפליקציה סגורה' : 'כשהאתר סגור';
const dateLabel = (time: number) => new Intl.DateTimeFormat('he-IL', {dateStyle:'short',timeStyle:'short'}).format(time);
const read = (key:string) => { try { return parseParkingReminder(localStorage.getItem(key)); } catch { return null; } };
async function showSystemReminder(reminder: ParkingReminder) {
  if (nativeBuild || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    const options: NotificationOptions = {tag:`tm-parking-${reminder.id}`, icon:'/icons/icon-192.png', lang:'he', dir:'rtl'};
    if (registration?.active) await registration.showNotification(title, options);
    else if (!document.hidden) new Notification(title, options);
  } catch { /* The in-app reminder remains visible if the system notification is unavailable. */ }
}

export function ParkingReminderRuntime({uid, open, onClose}: {uid:string; open:boolean; onClose:()=>void}) {
  const key = parkingReminderKey(uid);
  const {showToast} = useToast();
  const [reminder, setReminder] = useState(() => read(key));
  function write(next: ParkingReminder | null) {
    if (next) localStorage.setItem(key, JSON.stringify(next)); else localStorage.removeItem(key);
    setReminder(next);
  }
  useEffect(() => {
    let timer: number | undefined;
    const refresh = () => {
      window.clearTimeout(timer);
      const pending = read(key);
      if (!pending) return;
      if (pending.reached) return;
      const wait = pending.dueAt - Date.now();
      if (wait > 0) { timer = window.setTimeout(refresh, Math.min(wait, 86_400_000)); return; }
      const reached = {...pending,reached:true};
      try { localStorage.setItem(key, JSON.stringify(reached)); } catch { /* Still show it this session. */ }
      setReminder(reached);
      showToast({tone:'info', title});
      void showSystemReminder(reached);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key !== key && event.key !== null) return;
      setReminder(read(key)); refresh();
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', onStorage);
    return () => {window.clearTimeout(timer); document.removeEventListener('visibilitychange',refresh); window.removeEventListener('focus',refresh);window.removeEventListener('storage',onStorage);};
  }, [key, reminder?.id, showToast]);

  return <>{reminder?.reached && !open ? <Sheet open title={title} onClose={() => { try {write(null);} catch {setReminder(null);} }}>
    <p className="care-quiet-note" data-testid="parking-reminder-due">מועד התזכורת: {dateLabel(reminder.dueAt)}</p>
    <Button full onClick={() => { try {write(null);} catch {setReminder(null);} }}>הבנתי</Button>
  </Sheet> : null}
  {open ? <ParkingReminderSheet active={reminder} onClose={onClose} onSet={write} /> : null}</>;
}

function ParkingReminderSheet({active,onClose,onSet}:{active:ParkingReminder|null; onClose:()=>void; onSet:(value:ParkingReminder|null)=>void}) {
  const pending=active && !active.reached ? active : null;
  const [editing,setEditing]=useState(false);
  const [mode,setMode]=useState<ParkingReminderChoice>('timer');
  const [minutes,setMinutes]=useState('30');
  const [clock,setClock]=useState('');
  const [clockNow,setClockNow]=useState(() => new Date());
  const [error,setError]=useState('');
  const [exportedId,setExportedId]=useState('');
  const [permission,setPermission]=useState(() => nativeBuild || typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);
  const edit=editing || !pending;
  const preview=mode === 'clock' ? parkingReminderTime('clock',clock,clockNow) : null;
  const exported=Boolean(pending && exportedId===pending.id);
  const change=(next:ParkingReminderChoice)=>{setMode(next);setError(''); if(next==='clock')setClockNow(new Date());};
  const configure = () => {
    const dueAt=parkingReminderTime(mode,mode === 'timer' ? minutes : clock,new Date());
    if(dueAt===null){setError('בחרו בין 1 ל־1440 דקות, או שעה תקינה.');return;}
    if(mode==='clock' && dueAt!==preview){setClockNow(new Date());setError('המועד השתנה. בדקו את התאריך ובחרו שוב.');return;}
    try {onSet({id:crypto.randomUUID(),dueAt,reached:false});setError('');setExportedId('');setEditing(false);} catch {setError('לא ניתן לשמור את התזכורת.');}
  };
  const calendar = async () => {
    if(!pending || pending.dueAt<=Date.now()) {setError('בחרו מועד עתידי לפני הוספה ליומן.');return;}
    try {if(await downloadTextFile(parkingReminderCalendar(pending),'parking-reminder.ics','text/calendar;charset=utf-8')){setError('');setExportedId(pending.id);}} catch {setError('לא ניתן להוריד את קובץ היומן.');}
  };
  const cancel=()=>{
    try {onSet(null);setError('');setExportedId('');setEditing(false);}
    catch {setError('לא ניתן לבטל את התזכורת.');}
  };
  const askPermission=()=>{
    void Notification.requestPermission().then(value=>{setPermission(value);setError(value==='granted'?'':'התראות הדפדפן לא אושרו.');})
      .catch(()=>setError('לא ניתן להפעיל התראות בדפדפן הזה.'));
  };
  return <Sheet open title="תזכורת לסיום חניה" onClose={onClose} className="parking-reminder-panel">
    <div className="parking-reminder-content" data-testid="parking-reminder-sheet">
      {edit ? <>
        <div className="parking-reminder-modes" role="group" aria-label="סוג תזכורת">
          <button type="button" aria-pressed={mode==='timer'} onClick={()=>change('timer')}>טיימר</button>
          <button type="button" aria-pressed={mode==='clock'} onClick={()=>change('clock')}>שעה נבחרת</button>
        </div>
        {mode==='timer' ? <Field label="תוך כמה דקות" type="number" min={1} max={1440} step={1} inputMode="numeric" value={minutes} onChange={event=>setMinutes(event.target.value)} /> :
          <Field label="שעת התזכורת" type="time" step={60} value={clock} onChange={event=>{setClock(event.target.value);setClockNow(new Date());setError('');}} />}
        {mode==='clock' && preview!==null ? <p className="parking-reminder-hint">מועד התזכורת: {dateLabel(preview)}</p> : null}
        {error ? <p role="alert" className="parking-reminder-hint text-danger">{error}</p> : null}
        <Button full data-testid="parking-reminder-set" onClick={configure}>{pending?'שמירת המועד החדש':'קביעת תזכורת'}</Button>
        <div className="parking-reminder-footer">
          <span className="parking-reminder-hint">{activeLabel}</span>
          {pending && permission==='default' ? <button type="button" onClick={askPermission}>התראות דפדפן</button> : null}
          {pending ? <button type="button" onClick={()=>{setEditing(false);setError('');}}>חזרה</button> : null}
        </div>
      </> : <>
        <div className="parking-reminder-summary" data-testid="parking-reminder-saved" role="status">
          <span className="parking-reminder-check"><CheckIcon size={19}/></span>
          <div><strong>תזכורת נשמרה</strong><span className="parking-reminder-hint">{activeLabel}</span></div>
          <div className="parking-reminder-date">
            <b><bdi>{new Intl.DateTimeFormat('he-IL',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(pending.dueAt)}</bdi></b>
            <span><bdi>{new Intl.DateTimeFormat('he-IL',{day:'numeric',month:'numeric',year:'numeric'}).format(pending.dueAt)}</bdi></span>
          </div>
        </div>
        <div className="parking-reminder-calendar">
          <Button full variant="line" aria-label={exported ? 'הורדה חוזרת' : 'הוספה ליומן הטלפון'} aria-describedby={exported ? undefined : 'parking-calendar-purpose'} onClick={()=>{void calendar();}}>
            <CalendarIcon size={18}/>
            <span>{exported ? 'הורדה חוזרת' : 'הוספה ליומן הטלפון'}</span>
            {!exported ? <small id="parking-calendar-purpose">{closedLabel}</small> : null}
          </Button>
          {exported ? <p className="parking-reminder-exported" role="status">פתחו את הקובץ ושמרו ביומן עם התראה.</p> : null}
        </div>
        {error ? <p role="alert" className="parking-reminder-hint text-danger">{error}</p> : null}
        <div className="parking-reminder-footer parking-reminder-saved-actions">
          <button type="button" onClick={()=>{setEditing(true);setError('');}} data-testid="parking-reminder-edit">עדכון מועד</button>
          <button type="button" onClick={cancel}>{nativeBuild ? 'ביטול תזכורת' : 'ביטול באתר'}</button>
        </div>
      </>}
    </div>
  </Sheet>;
}
