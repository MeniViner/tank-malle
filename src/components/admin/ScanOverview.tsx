import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { int, percentPlain } from '../../lib/format';
import { adminScanReport, attemptNames } from '../../lib/scan/adminReport';
import { readScanWindow, type ScanWindow } from '../../lib/scan/adminScanWindow';

export function WindowCoverage({ window, days, maximum }: { window: ScanWindow; days: number; maximum: number }) {
  return <p className="oc-note">
    <bdi>{int(days)}</bdi> ימים אחרונים · <bdi>{int(window.rows.length)}</bdi> ניסיונות תקינים ששותפו
    {window.truncated ? <> · מוגבל ל־<bdi>{int(maximum)}</bdi> רשומות אחרונות; התקופה חלקית</> : null}
    {window.dropped ? <> · <bdi>{int(window.dropped)}</bdi> רשומות לא תקינות הושמטו</> : null}
    <br />הנתונים משקפים רק דיווחים שהתקבלו, ולא את כלל המשתמשים או הצילומים.
  </p>;
}

const rate = (part: number, total: number) => total ? percentPlain(part / total * 100, 0) : '—';
const scanHref = (days: number, extra = '') => '/admin?tab=scan&days=' + days + extra;
const metric = (label: string, value: number | string, detail?: string) => <div key={label}><bdi>{typeof value === 'number' ? int(value) : value}</bdi><span>{label}</span>{detail && <small>{detail}</small>}</div>;

export function ScanSummary({ window, days, maximum, compact = false }: { window: ScanWindow; days: number; maximum: number; compact?: boolean }) {
  const s = useMemo(() => adminScanReport(window.rows), [window.rows]);
  const t = s.taskResults;
  return <section className="oc-panel oc-scan-summary" aria-label="מבט על סריקות">
    <header><h2>מבט על סריקות</h2>{compact && <Link className="oc-link" to={scanHref(days)}>לדוח המלא</Link>}</header>
    <WindowCoverage window={window} days={days} maximum={maximum} />
    <div className="oc-scan-metrics">
      {metric('ניסיונות', s.total)}
      {metric('מפגשי סריקה', s.sessions)}
      {metric('משימות צג', s.tasks, 'צג אחד במפגש')}
      {metric('משתמשים שדיווחו', s.people)}
    </div>
    {s.total > 0 && <>
      <h3>מסירה במשימות הצג שנצפו</h3>
      <p className="oc-note">לפי המסירה שנצפתה בתקופה, לא בהכרח התוצאה הסופית של התדלוק.</p>
      <div className="oc-scan-distribution">
        {([
          ['אוטומטית', t.automatic, 'automatic'],
          ['באישור בלבד', t.confirmed, 'confirmed'],
          ['מעבר ידני ללא מסירה', t.manual, 'manual'],
          ['ללא מסירה שנצפתה', t.noDelivery, 'failed'],
          ['מידע חלקי / ישן', t.unknown, 'legacy'],
        ] as const).map(([label, count, cls]) =>
          <div key={cls} className="oc-scan-distribution-row"><span>{label}</span><span className="oc-meter" aria-hidden="true"><i data-class={cls} style={{ width: s.tasks ? count / s.tasks * 100 + '%' : '0%' }} /></span><bdi>{int(count)} / {int(s.tasks)}</bdi></div>)}
      </div>
      {!compact && <><h3>תוצאות הניסיונות</h3><div className="oc-scan-counts">
        {Object.entries(s.attempts).map(([key, count]) =>
          <Link className="oc-scan-count" key={key} to={scanHref(days, '&attemptClass=' + key)}><span>{attemptNames[key as keyof typeof attemptNames]}</span><bdi>{int(count)}</bdi></Link>)}
      </div></>}
      {!compact && <div className="oc-scan-metrics">
        {metric('מסירות מקומיות', s.readers.local)}
        {metric('מסירות מהענן', s.readers.cloud)}
        {metric('מסירה אוטומטית בניסיון 1', t.firstAutomatic, 'מתוך ' + int(s.tasks) + ' משימות שנצפו')}
        {metric('כיסוי תיעוד v2', rate(s.v2, s.total), int(s.v2) + ' מתוך ' + int(s.total))}
      </div>}
      {!compact && <div className="oc-scan-metrics">
        {metric('שמירה זהה למסירה שניתן לשייך', rate(s.saved.unchanged, s.saved.comparable), int(s.saved.unchanged) + ' מתוך ' + int(s.saved.comparable))}
        {metric('ערך השתנה בשמירה', s.saved.changed)}
        {metric('מסירות ללא שמירה מדווחת', s.saved.missing)}
        {metric('מסירות שלא ניתן לשייך לשמירה', s.saved.protectedOrUnapplied)}
      </div>}
      <p className="oc-note">{compact && <>מתוך הניסיונות: {int(s.readers.local)} מסירות מקומיות · {int(s.readers.cloud)} מסירות מהענן · {rate(s.v2,s.total)} כיסוי תיעוד v2. </>}התאמה לשמירה אינה אימות מול התמונה. מקור השדות והמסירה אינם ידועים בדיווחים ישנים. חסר מידע גם כשהשמירה עדיין בהמתנה.</p>
      {!compact && s.attempts.legacy > 0 && <p className="oc-note">דיווחים ישנים: {int(s.legacyRead)} קריאות שסומנו כמוצגות; מתוכן {int(s.legacyCompared)} עם ערך קריאה ושמירה להשוואה, {int(s.legacyUnchanged)} זהות לשמירה ו־{int(s.legacyCompared - s.legacyUnchanged)} שונות. סוג הסיוע אינו ידוע, ולכן אינן נספרות כמסירות אוטומטיות מתועדות.</p>}
      <div className="oc-scan-exceptions">
        <Link to={scanHref(days, '&attention=technical')}>שגיאות עיבוד / זמן: <bdi>{int(s.technicalFailure)}</bdi></Link>
        <Link to={scanHref(days, '&attention=invalid')}>צילומים לא תקינים: <bdi>{int(s.invalidCapture)}</bdi></Link>
        <Link to={scanHref(days, '&attemptClass=failed')}>ללא זיהוי: <bdi>{int(s.attempts.failed)}</bdi></Link>
      </div>
    </>}
    {!s.total && <p className="oc-empty">לא התקבלו דגימות תקינות בחלון זה.</p>}
  </section>;
}

/** Bounded overview fetch: only contact the server when the owner opens/refreshes the overview. */
export function RecentScanOverview() {
  const [window, setWindow] = useState<ScanWindow | null>();
  useEffect(() => {
    let current = true;
    const now = Date.now();
    void readScanWindow(now - 7 * 86_400_000, now, 250).then(w => { if (current) setWindow(w); },
      () => { if (current) setWindow(null); });
    return () => { current = false; };
  }, []);
  if (window) return <ScanSummary window={window} days={7} maximum={250} compact />;
  return <section className="oc-panel"><header><h2>מבט על סריקות</h2><Link className="oc-link" to={scanHref(7)}>לדוח המלא</Link></header>
    <p className="oc-note" role={window === null ? 'alert' : 'status'}>{window === null ? 'נתוני הסריקה אינם זמינים כרגע.' : 'טוענים את הדיווחים האחרונים…'}</p></section>;
}
