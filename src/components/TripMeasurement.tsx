import { useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { canCaptureTrips, controlTrips, useTripSnapshot } from '../lib/native/trips';
import { compareTripForecasts, type TripComparison } from '../lib/tank/tripComparison';
import { trackUsage } from '../lib/monitoring/usage';
import { num, vehicleLabel } from '../lib/format';
import { useAccountScope } from './account/useAccountScope';
import { GroupRow } from './DesignPrimitives';
import { AndroidAutoIcon, GaugeIcon, InfoIcon } from './icons';
import { Toggle } from './Segmented';
import { Button } from './Button';
import { ConfirmDialog, Sheet } from './Sheet';

const labels = { off: 'מדידה כבויה', waiting: 'ממתין לחיבור Android Auto', recording: 'מחובר · מודד תנועה', no_gps: 'מיקום מדויק אינו זמין' };

export function TripMeasurement() {
  const { user } = useAuth();
  const { activeVehicle, fillups, observations, demo } = useData();
  const scope = user && activeVehicle ? user.uid + '/' + activeVehicle.id : '';
  const { status, trips, capturedAt } = useTripSnapshot(scope);
  const captureScope = useAccountScope(scope);
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [report, setReport] = useState<TripComparison | null>(null);
  if (!activeVehicle || !scope || demo || !canCaptureTrips()) return null;
  const car = activeVehicle;
  const handle = async (action:'start'|'stop'|'clear') => {
    if (sending.current || !capturedAt) return;
    const current = captureScope();
    sending.current = true; setBusy(true); setError('');
    try {
      await controlTrips(scope, action);
      if (!current()) return;
      if (action === 'start') trackUsage('trip_measurement_armed');
      if (action === 'clear') { setReport(null); setConfirm(false); setReportOpen(false); }
    } catch (e) {
      if (current()) setError(e instanceof Error && /[א-ת]/.test(e.message) ? e.message : 'המדידה לא עודכנה. בדקו הרשאות ונסו שוב.');
    } finally { sending.current = false; if (current()) setBusy(false); }
  };
  return <>
    <div className="settings-car-card">
      <span className="settings-tile" aria-hidden="true"><AndroidAutoIcon size={23}/></span><div><strong>{vehicleLabel(car)}</strong><small>הרכב הפעיל</small></div>
      <span className="settings-car-state" role="status">{capturedAt ? labels[status] : 'בודקים את מצב המדידה'}</span>
      <p>להגדרה כשהרכב עומד.</p>
    </div>
    <section className="account-section" aria-labelledby="trip-measurement">
      <h2 id="trip-measurement" className="account-section-title">מדידת נסיעות</h2>
      <div className="tm-group">
        <GroupRow title="מדידת מרחק לרכב הזה" icon={<GaugeIcon/>}>
          <button type="button" className="settings-info" aria-label="איך פועלת מדידת נסיעות" aria-haspopup="dialog"
            aria-expanded={infoOpen} onClick={()=>setInfoOpen(true)}><InfoIcon size={17}/></button>
          <Toggle ariaLabel="מדידת מרחק לרכב הזה" checked={status !== 'off'} disabled={busy || !capturedAt} onChange={on=>void handle(on ? 'start' : 'stop')}/>
        </GroupRow>
        <GroupRow title="מדידות והשוואה" icon={<GaugeIcon/>} subtitle={trips.length ? `${num(trips.reduce((sum,t)=>sum+t.km,0),1)} ק״מ שנמדדו` : 'זמין אחרי שנשמרות נסיעות'}
          onClick={()=>setReportOpen(true)} disabled={!trips.length}/>
      </div>
      {error && <p className="account-error" role="alert">{error}</p>}
    </section>
    <Sheet open={infoOpen} onClose={()=>setInfoOpen(false)} title="איך פועלת מדידת נסיעות?">
      <div className="trip-measurement-help">
        <section><h3>מה מודדים?</h3><p>כשהמדידה פעילה, הטלפון משתמש ב־GPS כדי לחשב כמה קילומטרים נסעתם ברכב הנבחר. המדידה מתחילה בחיבור ל־<bdi>Android Auto</bdi> ומסתיימת בניתוק.</p></section>
        <section><h3>איך זה עוזר?</h3><p>המרחק שנסעתם מאז התדלוק עוזר להעריך כמה דלק נשאר וכמה רחוק אפשר לנסוע. אחרי תדלוק מלא אפשר לבדוק ב״מדידות והשוואה״ אם המדידה שיפרה את האומדן.</p></section>
        <section><h3>מה נשמר?</h3><p>זמן ומרחק נשמרים במכשיר עד 90 יום. המסלול לא נשמר. אפשר למחוק את המדידות בכל עת.</p></section>
        <p>נוסעים ברכב אחר? כבו את המדידה. אחרי הפעלה מחדש של הטלפון צריך להפעיל אותה שוב.</p>
        <Button full onClick={()=>setInfoOpen(false)}>הבנתי</Button>
      </div>
    </Sheet>
    <Sheet open={reportOpen} onClose={()=>{if(!busy)setReportOpen(false);}} title="מדידות והשוואה">
      <div className="account-sheet-stack">
        <Button variant="secondary" onClick={()=>{
          const next=compareTripForecasts(car,fillups,observations,trips,Date.now()); setReport(next);
          if (next.samples) trackUsage('trip_comparison_scored');
        }}>השוואה מול תדלוקים מלאים</Button>
        {report && <p role="status">{report.meanAbsoluteLiters ? <>שגיאה ממוצעת ב־{report.samples} תדלוקים מתאימים. ב־{report.withCapture} מהם נקלט מרחק GPS. לפי ההרגלים {num(report.meanAbsoluteLiters.baseline,1)} ל׳, עם GPS {num(report.meanAbsoluteLiters.withGps,1)} ל׳. הערכת יתר לפי ההרגלים ב־{report.optimistic.baseline} ועם GPS ב־{report.optimistic.withGps}.{report.meanAbsoluteKm && <> טעות המרחק לפי ההרגלים: {num(report.meanAbsoluteKm.baseline,1)} ק״מ; עם GPS: {num(report.meanAbsoluteKm.withGps,1)} ק״מ.</>}</> : 'עדיין אין תדלוק מלא מתאים אחרי נסיעה שנמדדה.'}</p>}
        <Button variant="secondary" onClick={()=>setConfirm(true)} disabled={busy}>מחיקת מדידות</Button>
      </div>
    </Sheet>
    <ConfirmDialog open={confirm} title="למחוק את מדידות הנסיעה?" body="מדידות המרחק של הרכב יימחקו מהמכשיר הזה. תדלוקים ורשומות ביומן לא יימחקו."
      confirmLabel="מחיקת מדידות" tone="danger" onConfirm={()=>void handle('clear')} onCancel={()=>{if(!busy)setConfirm(false);}}/>
  </>;
}
