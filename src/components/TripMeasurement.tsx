import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { canCaptureTrips, controlTrips, useTripSnapshot } from '../lib/native/trips';
import { compareTripForecasts, type TripComparison } from '../lib/tank/tripComparison';
import { trackUsage } from '../lib/monitoring/usage';
import { num } from '../lib/format';

const labels = { off: 'כבוי', waiting: 'ממתין לחיבור Android Auto', recording: 'מחובר · מודד תנועה', no_gps: 'מיקום מדויק אינו זמין' };

export function TripMeasurement() {
  const {user} = useAuth();
  const {activeVehicle, fillups, observations, demo} = useData();
  const scope = user && activeVehicle ? user.uid + '/' + activeVehicle.id : '';
  const {status, trips} = useTripSnapshot(scope);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState<TripComparison | null>(null);
  if (!activeVehicle || !scope || demo || !canCaptureTrips()) return null;
  const handle = async (action:'start'|'stop'|'clear') => {
    setBusy(true); setError('');
    try {
      await controlTrips(scope, action);
      if (action === 'start') trackUsage('trip_measurement_armed');
      if (action === 'clear') setReport(null);
    } catch (e) { setError(e instanceof Error && /[א-ת]/.test(e.message) ? e.message : 'המדידה לא הופעלה. יש לפתוח את האפליקציה ולבדוק הרשאת מיקום.'); }
    finally { setBusy(false); }
  };
  return <section className="tm-card p-4" aria-labelledby="trip-measurement">
    <h2 id="trip-measurement">מדידת נסיעות · {activeVehicle.nickname || activeVehicle.model}</h2>
    <p>אחרי ההפעלה, חיבור Android Auto מפעיל את ה־GPS וניתוק מפסיק אותו. כל חיבור משויך לרכב הזה. בנסיעה ברכב אחר יש לכבות את המדידה.</p>
    <p>נשמרים בטלפון זמן ומרחק למשך 90 יום. המסלול עצמו אינו נשמר. אחרי הפעלה מחדש של המכשיר יש להפעיל שוב.</p>
    <p role="status">{labels[status]} · {num(trips.reduce((sum,t)=>sum+t.km,0),1)} ק״מ שנמדדו</p>
    <button type="button" className="tm-action" disabled={busy} onClick={()=>void handle(status === 'off' ? 'start' : 'stop')}>{status === 'off' ? 'הפעלת מדידה לרכב הזה' : 'כיבוי מדידה'}</button>
    {trips.length > 0 && <><button type="button" className="tm-action" onClick={()=>{
      const next=compareTripForecasts(activeVehicle,fillups,observations,trips,Date.now());
      setReport(next);
      if (next.samples) trackUsage('trip_comparison_scored');
    }}>השוואה מול תדלוקים מלאים</button>
    <button type="button" className="tm-action" disabled={busy} onClick={()=>{if(window.confirm('למחוק את מדידות הנסיעה של הרכב מהמכשיר?'))void handle('clear');}}>מחיקת מדידות</button></>}
    {report && <p role="status">{report.meanAbsoluteLiters ? <>שגיאה ממוצעת ב־{report.samples} תדלוקים מתאימים. ב־{report.withCapture} מהם נקלט מרחק GPS. לפי ההרגלים {num(report.meanAbsoluteLiters.baseline,1)} ל׳, עם GPS {num(report.meanAbsoluteLiters.withGps,1)} ל׳. הערכת יתר לפי ההרגלים ב־{report.optimistic.baseline} תדלוקים ועם GPS ב־{report.optimistic.withGps}. {report.meanAbsoluteKm && <>טעות המרחק הייתה {num(report.meanAbsoluteKm.baseline,1)} ק״מ לפי ההרגלים ו־{num(report.meanAbsoluteKm.withGps,1)} ק״מ עם GPS.</>}</> : 'עדיין אין תדלוק מלא מתאים להשוואה אחרי נסיעה שנמדדה.'}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
