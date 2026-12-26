import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { isEv } from '../../lib/vehicle/v3Fields';
import { nativeBuild } from '../../lib/native/platform';
import { trackUsage } from '../../lib/monitoring/usage';
import {
  VALID_TIRE_INTERVAL, TIRE_AIR_PRESETS, readTireAirPlan, newTireAirPlan, tireAirKey, tireAirCount, tireAirCountsRefuel,
  tireAirDueOnFinish, respondToTireAir, type TireAirPlan,
} from '../../lib/tireAirReminder';
import { Button } from '../Button';
import { BellIcon, ChevronStart, CloseIcon, TireAirIcon } from '../icons';
import { Sheet } from '../Sheet';
import { TireAirContext, type TireAirControls } from './tireAirContext';
import './tire-air.css';

const changeEvent = 'tm-tire-air-storage';
function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener(changeEvent, onChange);
  return () => { window.removeEventListener('storage', onChange); window.removeEventListener(changeEvent, onChange); };
}
const storageData = (key: string | null) => {
  try { return key ? localStorage.getItem(key) : null; } catch { return null; }
};

export function TireAirReminderProvider({ children }: { children: ReactNode }) {
  const { user, signingOut } = useAuth();
  const { ready, activeVehicle, accountDeletionPending, sharedSelectionPending, fillups, loadingFillups, fillupsFromCache, pendingFillupIds } = useData();
  const { showToast } = useToast();
  const key = ready && !signingOut && !accountDeletionPending && !sharedSelectionPending && user && activeVehicle && !activeVehicle.sharedAccess && !isEv(activeVehicle)
    ? tireAirKey(user.uid, activeVehicle.id) : null;
  const rawPlan = useSyncExternalStore(subscribe, () => storageData(key));
  const plan = useMemo(() => readTireAirPlan(rawPlan), [rawPlan]);
  const count = plan ? tireAirCount(plan, fillups, pendingFillupIds) : 0;
  const [setup, setSetup] = useState<{ key: string; savedId: string } | null>(null);
  const [prompt, setPrompt] = useState<{ key: string; currentId: string | null; continue?: () => void } | null>(null);
  const [finishPending, setFinishPending] = useState<{ key: string; id: string; rawPlan: string | null } | null>(null);
  const setupHere = key && setup?.key === key ? setup : null;
  const promptHere = key && prompt?.key === key && plan ? prompt : null;
  const audio = useRef<AudioContext | null>(null);
  const announcedSnooze = useRef<string | null>(null);
  const requested = useRef<string | null>(null);
  const deadline = plan?.snoozedUntil ?? null;
  useEffect(() => {
    if (!nativeBuild || (!ready && !signingOut && !accountDeletionPending)) return;
    let active = true;
    const ask = !!deadline && requested.current === `${key}:${deadline}`;
    void import('../../lib/native/reminders').then(({syncTireSnooze}) =>
      syncTireSnooze(deadline, ask, () => active)
    ).catch(() => false).then(scheduled => {
      if (!active || !ask) return;
      requested.current = null;
      if (!scheduled) showToast({tone:'info',title:'התזכורת תופיע באפליקציה',detail:'לא ניתן לתזמן התראה במכשיר. בדקו את הרשאות ההתראות.'});
    });
    return () => { active = false; };
  }, [key, deadline, ready, signingOut, accountDeletionPending, showToast]);
  const [previousKey, setPreviousKey] = useState(key);
  if (key !== previousKey) { setPreviousKey(key); setSetup(null); setPrompt(null); setFinishPending(null); }
  useEffect(() => () => { void audio.current?.close().catch(() => {}); audio.current = null; }, []);

  function save(value: TireAirPlan | null) {
    if (!key) return false;
    try {
      if (value) localStorage.setItem(key, JSON.stringify(value)); else localStorage.removeItem(key);
      window.dispatchEvent(new Event(changeEvent));
      return true;
    } catch {
      showToast({ tone: 'error', title: 'התזכורת לא נשמרה', detail: 'בדקו שאפשר לשמור נתונים במכשיר הזה.' });
      return false;
    }
  }

  const playSound = useCallback(() => {
    try {
      const ctx = audio.current;
      if (ctx?.state !== 'running') return;
      for (const [i, frequency] of [660, 880].entries()) {
        const start = ctx.currentTime + i * .15;
        const node = ctx.createOscillator(); const volume = ctx.createGain();
        node.type = 'sine'; node.frequency.setValueAtTime(frequency, start);
        volume.gain.setValueAtTime(.001, start); volume.gain.exponentialRampToValueAtTime(.13, start + .025);
        volume.gain.exponentialRampToValueAtTime(.001, start + .13);
        node.connect(volume); volume.connect(ctx.destination); node.start(start); node.stop(start + .14);
        node.onended = () => { node.disconnect(); volume.disconnect(); };
      }
    } catch { /* The visual reminder remains available. */ }
  }, []);

  useEffect(() => {
    const deadline = plan?.snoozedUntil;
    if (!key || deadline == null || promptHere || setupHere) return;
    const check = () => {
      if (document.visibilityState === 'hidden' || Date.now() < deadline || announcedSnooze.current === `${key}:${deadline}`) return;
      announcedSnooze.current = `${key}:${deadline}`;
      trackUsage('tire_air_shown'); playSound(); setPrompt({ key, currentId: null });
    };
    const id = window.setTimeout(check, Math.min(2_147_483_647, Math.max(0, deadline - Date.now())));
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => { window.clearTimeout(id); document.removeEventListener('visibilitychange', check); window.removeEventListener('focus', check); };
  }, [key, plan?.snoozedUntil, promptHere, setupHere, playSound]);

  // Finish stays usable offline. If the app has not yet observed the saved
  // document on the server, check again when its live snapshot catches up.
  useEffect(() => {
    if (!finishPending || !key || finishPending.key !== key) return;
    const planChanged = !plan || finishPending.rawPlan !== rawPlan;
    const saved = fillups.find(fillup => fillup.id === finishPending.id);
    if (!planChanged && (loadingFillups || fillupsFromCache || promptHere || setupHere || !saved || pendingFillupIds.has(saved.id))) return;
    // The saved screen can be leaving in this same render. Open the modal
    // after the new route commits, and cancel if the vehicle or plan changes.
    const id = window.setTimeout(() => {
      setFinishPending(null);
      if (planChanged || !plan || !saved || !tireAirCountsRefuel(plan, saved, pendingFillupIds) || !tireAirDueOnFinish(plan, count)) return;
      trackUsage('tire_air_shown');
      setPrompt({ key, currentId: saved.id });
    }, 0);
    return () => window.clearTimeout(id);
  }, [finishPending, key, plan, rawPlan, loadingFillups, fillupsFromCache, promptHere, setupHere, pendingFillupIds, fillups, count]);

  function respond(choice: 'done' | 'snooze' | 'next') {
    if (!plan || !promptHere) return;
    if (choice === 'snooze' && !nativeBuild) {
      try {
        if (!audio.current && typeof AudioContext === 'function') audio.current = new AudioContext();
        void audio.current?.resume().catch(() => {});
      } catch { /* Use the visual reminder if audio is unavailable. */ }
    }
    const next = respondToTireAir(plan, choice, { now: Date.now(), count, currentId: promptHere.currentId });
    requested.current = next.snoozedUntil ? `${key}:${next.snoozedUntil}` : null;
    if (!save(next)) return;
    trackUsage(choice === 'done' ? 'tire_air_done' : choice === 'snooze' ? 'tire_air_snoozed' : 'tire_air_next_refuel');
    setPrompt(null);
    promptHere.continue?.();
  }

  const controls: TireAirControls = {
    enabled: !!key,
    configured: !!plan,
    openSetup(savedId) { if (key) setSetup({ key, savedId }); },
    presentAtFinish(savedId, next) {
      if (promptHere) return true;
      if (!key || !plan || plan.snoozedUntil !== null) return false;
      const saved = fillups.find(fillup => fillup.id === savedId);
      if (loadingFillups || fillupsFromCache || !saved || pendingFillupIds.has(savedId)) {
        setFinishPending({ key, id: savedId, rawPlan });
        return false;
      }
      setFinishPending(null);
      if (!tireAirCountsRefuel(plan, saved, pendingFillupIds) || !tireAirDueOnFinish(plan, count)) return false;
      trackUsage('tire_air_shown');
      setPrompt({ key, currentId: savedId, continue: next });
      return true;
    },
  };
  return <TireAirContext.Provider value={controls}>
    {children}
    {setupHere && <TireAirSetup plan={plan} onClose={() => setSetup(null)} onSave={interval => {
      const value = plan ? { ...plan, interval, nextCount: interval, snoozedUntil: null } : newTireAirPlan(interval, Date.now(), setupHere.savedId);
      if (!save(value)) return;
      if (!plan) trackUsage('tire_air_enabled');
      setSetup(null);
    }} onDisable={() => { if (save(null)) setSetup(null); }} />}
    {promptHere && <Sheet open title="מילאת אוויר בצמיגים?" onClose={() => { /* Use one of the three actions. */ }}
      className="tire-air-sheet tire-air-prompt" header={<TireAirHeader title="מילאת אוויר בצמיגים?" subtitle="תזכורת תחזוקה" />}>
      {count > 0 && <p className="tire-air-count"><bdi>{count}</bdi> {count === 1 ? 'תדלוק מאז האיפוס האחרון' : 'תדלוקים מאז האיפוס האחרון'}</p>}
      <div className="tire-air-actions">
        <div className="tire-air-split">
          <Button full variant="ink" onClick={() => respond('done')}>מילאתי אוויר</Button>
          <button type="button" className="tm-button tire-air-snooze" aria-label="להזכיר בעוד 5 דקות" onClick={() => respond('snooze')}>
            <BellIcon size={20} /><span>בעוד 5 דק׳</span>
          </button>
        </div>
        <Button full variant="line" onClick={() => respond('next')}>להזכיר בתדלוק הבא</Button>
      </div>
    </Sheet>}
  </TireAirContext.Provider>;
}

function TireAirHeader({ title, subtitle, onClose }: { title: string; subtitle?: string; onClose?: () => void }) {
  return <div className="tire-air-header">
    <span className="tire-air-gauge" aria-hidden="true"><TireAirIcon size={30} /></span>
    <div>{subtitle && <p>{subtitle}</p>}<h2>{title}</h2></div>
    {onClose && <button type="button" className="tm-icon-button tm-sheet-close" aria-label="סגירה" onClick={onClose}><CloseIcon size={20} /></button>}
  </div>;
}

function TireAirSetup({ plan, onClose, onSave, onDisable }: {
  plan: TireAirPlan | null; onClose: () => void; onSave: (n: number) => void; onDisable: () => void;
}) {
  const [custom, setCustom] = useState(!!plan && !TIRE_AIR_PRESETS.some(n => n === plan.interval));
  const [interval, setInterval] = useState(plan ? String(plan.interval) : '3');
  const value = /^[0-9]+$/.test(interval) ? Number(interval) : NaN;
  return <Sheet open title="תזכורת לניפוח צמיגים" onClose={onClose} className="tire-air-sheet tire-air-setup"
    header={<TireAirHeader title="תזכורת לניפוח צמיגים" onClose={onClose} />}>
    <p className="tire-air-question">כל כמה תדלוקים להזכיר?</p>
    <div role="group" aria-label="כל כמה תדלוקים להזכיר" className="tire-air-options">
      {TIRE_AIR_PRESETS.map(n => <button type="button" key={n} aria-pressed={!custom && n === value} onClick={() => { setCustom(false); setInterval(String(n)); }}>
        <bdi>{n}</bdi><span>תדלוקים</span>
      </button>)}
    </div>
    {!custom ? <button type="button" className="tire-air-custom" onClick={() => { setCustom(true); setInterval(''); }}>בחירת מספר אחר<ChevronStart size={17} /></button> :
      <label className="tire-air-custom">מספר תדלוקים<input autoFocus type="text" inputMode="numeric" value={interval} onChange={e => setInterval(e.currentTarget.value)} dir="ltr" /></label>}
    <Button full variant="ink" disabled={!VALID_TIRE_INTERVAL(value)} onClick={() => onSave(value)}>{plan ? 'שמירת תזכורת' : 'הפעלת תזכורת'}</Button>
    {plan && <Button full variant="ghost" onClick={onDisable}>כיבוי תזכורת</Button>}
  </Sheet>;
}
