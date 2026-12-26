import { compatibleAccept } from '../../lib/scan/engine/accept';
import { hasCompatibleScale } from '../../lib/scan/engine/version';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ScanInvestigation } from './ScanInvestigation';
import { doc, getDoc } from 'firebase/firestore';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { db } from '../../lib/firebase';
import { dayMonthShort, int, num } from '../../lib/format';
import { ACCEPT, ENGINE_VERSION } from '../../lib/scan/engine';
import { offeredReading, median, type ScanSampleRow } from '../../lib/scan/sampleStats';
import { adminReportBy, adminReportByDay, adminScanReport, attemptClass, attemptNames, cloudClass, deliveryReader } from '../../lib/scan/adminReport';
import { ScanSummary, WindowCoverage } from './ScanOverview';
import { readScanWindow, type ScanWindow } from '../../lib/scan/adminScanWindow';
import { Num } from '../Num';
import { NumericText } from '../Fmt';
import { InfoTip } from '../InfoTip';
import { Segmented } from '../Segmented';
import '../../owner-console.css';

const LIMIT = 3000;
const KIND = { pump: 'משאבה', odometer: 'קילומטראז׳' } as const, SOURCE = { camera: 'מצלמה', file: 'תמונה מהמכשיר' } as const;
const PLATFORM: Record<string, string> = { android: 'אנדרואיד', ios: 'אייפון', other: 'אחר' };
const SERIES = [['automatic', 'אוטומטית', 'var(--accent)'], ['confirmed', 'באישור', 'var(--better)'], ['noDelivery', 'ללא מסירה', 'var(--ink-3)'], ['legacy', 'ישן', 'var(--surface-2)'], ['unknown', 'לא מסווג', 'var(--danger)']] as const;

type Tuning = { engine: number; accept: Record<string, number>; updatedAt: number | null; labeled: Record<string, number> } | null;
type Picture = { w: number; h: number; jpeg: string; role?: string; text?: string };

/** How well the photo reader does in people's hands: every attempt, and what they finally saved. */
export function ScanAccuracy({ gemini = false }: { gemini?: boolean }) {
  const [params, setParams] = useSearchParams();
  const periodParam = params.get('days');
  const days = periodParam === '7' || periodParam === '30' || periodParam === '90' ? periodParam : gemini ? '7' : '30';
  function setDays(value: '7' | '30' | '90') {
    const next = new URLSearchParams(params);
    next.set('days', value); next.delete('sample'); setParams(next);
  }
  const [loaded, setLoaded] = useState<{ days: string; window: ScanWindow | null } | null>(null), [tuning, setTuning] = useState<Tuning>(null);
  const [now] = useState(() => Date.now());
  const window = loaded?.days === days ? loaded.window : null;
  const rows = window?.rows ?? null, error = loaded?.days === days && loaded.window === null;
  // Cache only exact windows: a wider page's dropped records cannot be safely assigned to a narrower window.
  const cache = useRef(new Map<string, ScanWindow>());
  useEffect(() => {
    let live = true;
    const from = now - Number(days) * 86_400_000;
    const previous = cache.current.get(days) ?? [...cache.current].find(([period, result]) =>
      Number(period) >= Number(days) && !result.truncated && !result.dropped)?.[1];
    if (previous && !cache.current.has(days)) {
      cache.current.set(days, { rows: previous.rows.filter(r => r.createdAt >= from), truncated:false, dropped:0 });
    }
    if (previous) { const cached = cache.current.get(days)!; queueMicrotask(() => { if (live) setLoaded({ days, window: cached }); }); return () => { live = false; }; }
    void readScanWindow(from, now, LIMIT).then(result => {
      cache.current.set(days, result);
      if (live) setLoaded({ days, window: result });
    }).catch(() => { if (live) setLoaded({ days, window: null }); });
    return () => { live = false; };
  }, [days, now]);
  useEffect(() => {
    let live = true;
    if (gemini) return;
    void getDoc(doc(db, 'appConfig', 'scanTuning')).then(s => {
      const d = s.data(); if (!live || !d) return;
      setTuning({ engine: Number(d.engine) || 0, accept: (d.accept ?? {}) as Record<string, number>, updatedAt: typeof d.updatedAt === 'number' ? d.updatedAt : null, labeled: (d.labeled ?? {}) as Record<string, number> });
    }).catch(() => {});
    return () => { live = false; };
  }, [gemini]);

  const stats = useMemo(() => {
    if (!rows || gemini) return null;
    const reads = rows.filter(r => ['automatic', 'confirmed'].includes(attemptClass(r)));
    return {
      bars: adminReportByDay(rows, now - Number(days) * 86_400_000, now),
      seconds: median(reads.filter(r => r.source === 'camera' && r.seconds > 0).map(r => r.seconds)),
      fileMs: median(rows.filter(r => r.source === 'file' && r.ms > 0).map(r => r.ms)),
      byKind: adminReportBy(rows, r => r.kind),
      byReader: adminReportBy(rows, r => deliveryReader(r)),
      bySource: adminReportBy(rows, r => r.source), byPlatform: adminReportBy(rows, r => r.platform),
      byVersion: adminReportBy(rows, r => `${r.appVersion} · מנוע ${r.engine || 'לא ידוע'}`),
      byAttempt: adminReportBy(rows, r => r.attempt >= 3 ? '3+' : String(r.attempt)).sort((a, b) => a.key.localeCompare(b.key)),
    };
  }, [rows, days, now, gemini]);

  const period = (<Segmented size="sm" value={days} onChange={setDays} ariaLabel="תקופה" options={[{ value: '7', label: '7 ימים' }, { value: '30', label: '30 ימים' }, { value: '90', label: '90 ימים' }]} />);
  if (gemini) return <>
    {period}
    {error ? <p role="alert">נתוני הסריקה לא נטענו. נסו לרענן.</p> : !rows ? <p role="status">טוענים…</p> :
      <GeminiReport key={days} rows={rows} window={window!} days={Number(days)} />}
  </>;

  const active = compatibleAccept(tuning?.engine??0,tuning&&hasCompatibleScale(tuning.engine)?tuning.accept:null);
  return <>
    <section aria-label="תקופת דוח הסריקה" className="flex min-w-0 flex-col gap-2">
      {period}
      {error ? <p role="alert" className="admin-empty">נתוני הסריקה לא נטענו. נסו לרענן.</p> : !window ? <p className="admin-empty" role="status">טוענים…</p> : <ScanSummary window={window} days={Number(days)} maximum={LIMIT} />}
    </section>
    {rows && <ScanInvestigation rows={rows} detail={row => <Problem row={row} investigation />} />}
    {stats && rows?.length ? <>
      <section className="admin-spend-card" aria-label="סריקות לפי יום">
        <div className="admin-group-head"><h2>לפי יום</h2></div><p className="oc-note">UTC · היום הראשון והאחרון עשויים להיות חלקיים.</p>
        <div className="admin-spend-plot" role="img" aria-label="מספר ניסיונות הסריקה בכל יום, לפי תוצאה">
          <ResponsiveContainer width="100%" height="100%"><BarChart data={stats.bars} margin={{ top: 12, right: 0, bottom: 0, left: 0 }}>
            <XAxis dataKey="day" reversed tickLine={false} axisLine={false} minTickGap={24} tickFormatter={d => dayMonthShort(new Date(`${d}T12:00:00`))} tick={{ fill: 'var(--ink-2)', fontSize: 12, fontFamily: 'var(--font-sans)' }} />
            <YAxis width={36} orientation="right" tickLine={false} axisLine={false} allowDecimals={false} tick={{ fill: 'var(--ink-2)', fontSize: 12, fontFamily: 'var(--font-mono)', direction: 'ltr' }} />
            <Tooltip cursor={{ fill: 'var(--surface-2)' }} content={({ active: on, payload }) => on && payload?.[0] ? <div className="admin-spend-tooltip"><strong><NumericText>{dayMonthShort(new Date(`${payload[0].payload.day}T12:00:00`))}</NumericText></strong>{SERIES.map(([key, label]) => <small key={key}>{label}: <Num>{int(Number(payload[0].payload[key]))}</Num></small>)}</div> : null} />
            {SERIES.map(([key, , fill]) => <Bar key={key} dataKey={key} stackId="a" fill={fill} stroke="var(--ink)" strokeWidth={1} maxBarSize={22} isAnimationActive={false} />)}
          </BarChart></ResponsiveContainer>
        </div>
        <p className="admin-scan-legend">{SERIES.map(([key, label, fill]) => <span key={key}><i style={{ background: fill }} aria-hidden="true" />{label}</span>)}</p>
        <ul className="sr-only">{stats.bars.filter(b => b.automatic + b.confirmed + b.noDelivery + b.legacy + b.unknown).map(b => <li key={b.day}><NumericText>{`${b.day}: ${SERIES.map(([key, label]) => `${label} ${b[key]}`).join(', ')}`}</NumericText></li>)}</ul>
      </section>

      <section className="oc-panel" aria-label="זמן וניסיונות">
        <header><h2>ביצועי סריקה</h2></header>
        <p className="oc-note">חציון זמן במצלמה עד מסירה אוטומטית או באישור: <bdi>{stats.seconds == null ? '—' : num(stats.seconds, 1)}</bdi> שנ׳ · חציון זמן עיבוד תמונה: <bdi>{stats.fileMs == null ? '—' : num(stats.fileMs / 1000, 1)}</bdi> שנ׳</p>
      </section>
      <Breakdown title="לפי מספר הניסיון" groups={stats.byAttempt.map(g => ({ label: `ניסיון ${g.key}`, report: g.report }))} />
      <Breakdown title="לפי סוג צג" groups={stats.byKind.map(g => ({ label: KIND[g.key], report: g.report }))} />
      <Breakdown title="לפי מסלול המסירה" groups={stats.byReader.map(g => ({ label: ({local:'מקומי',cloud:'ענן',none:'ללא מסירה',legacy:'דיווח ישן',unknown:'לא מסווג'})[g.key], report: g.report }))} />
      <Breakdown title="לפי מקור" groups={stats.bySource.map(g => ({ label: SOURCE[g.key], report: g.report }))} />
      <Breakdown title="לפי מכשיר" groups={stats.byPlatform.map(g => ({ label: PLATFORM[g.key] ?? g.key, report: g.report }))} />
      <Breakdown title="לפי גרסה ומנוע" groups={stats.byVersion.map(g => ({ label: g.key, report: g.report }))} />

      <section className="flex min-w-0 flex-col gap-2" aria-label="ספי הביטחון">
        <div className="admin-group-head"><h2>ספי הביטחון</h2><InfoTip label="על הכיוונון האוטומטי"><p>לכוונון נדרש אימות עצמאי מול התמונה. ערך שנשמר בטופס לבדו אינו מספיק.</p></InfoTip></div>
        <div className="admin-group">
          <Row label="קילומטראז׳ · יש קריאה קודמת" value={num(active.odometer, 2)} detail={active.odometer === ACCEPT.odometer ? 'מובנה' : 'מכוונן'} />
          <Row label="קילומטראז׳ · קריאה ראשונה" value={num(active.odometerFirst, 2)} detail={active.odometerFirst === ACCEPT.odometerFirst ? 'מובנה' : 'מכוונן'} />
          <Row label="משאבה" value={num(active.pump, 2)} detail={active.pump === ACCEPT.pump ? 'מובנה' : 'מכוונן'} />
        </div>
        <p className="helper"><NumericText>{tuning?.updatedAt ? `כיוונון אחרון: ${dayMonthShort(tuning.updatedAt)}${tuning.engine!==ENGINE_VERSION&&hasCompatibleScale(tuning.engine)?' · נשמרו ספים מחמירים מהמנוע הקודם':tuning.engine !== ENGINE_VERSION ? ' · למנוע קודם, לא בשימוש' : ''}` : 'בשימוש הספים המובנים.'}</NumericText></p>
      </section>

    </> : null}
  </>;
}

function GeminiReport({ rows, window, days }: { rows: ScanSampleRow[]; window: ScanWindow; days: number }) {
  const [filter, setFilter] = useState<{ label: string; matches: ScanSampleRow[] } | null>(null);
  const cloud = rows.filter(row => ['offered','delivered','miss','preflight'].includes(cloudClass(row)));
  const suggestions = cloud.filter(row => ['offered','delivered'].includes(cloudClass(row)));
  // A local offer cannot be attributed to Gemini merely because a cloud stage was reported.
  const cloudValue = (row: ScanSampleRow) => row.evidence
    ? cloudClass(row) === 'delivered' ? row.evidence.offered : null
    : row.fallback === 'read' ? row.guess : null;
  const outcomes: [string, ScanSampleRow[]][] = [
    ['הצעה שנשמרה כפי שהוצעה', suggestions.filter(row => row.final && cloudValue(row) && cloudValue(row) === row.final)],
    ['הצעה ששונתה בשמירה', suggestions.filter(row => row.final && cloudValue(row) && cloudValue(row) !== row.final)],
    ['קריאה ללא הצעה', cloud.filter(row => cloudClass(row) === 'miss')],
    ['ללא ערך ענן מקושר לשמירה', suggestions.filter(row => !row.final || !cloudValue(row))],
    ['בדיקה מקדימה ללא תשובה מתועדת', cloud.filter(row => cloudClass(row) === 'preflight')],
  ];
  function count(label: string, matches: ScanSampleRow[]) {
    return <button type="button" className="oc-report-count" aria-label={label + ' · ' + int(matches.length)}
      aria-pressed={filter?.label === label} disabled={!matches.length} onClick={() => setFilter({ label, matches })}>
      <Num>{int(matches.length)}</Num></button>;
  }
  return <>
    <section className="oc-panel"><header><h2>מה קרה להצעות הסריקה?</h2><Link className="oc-link" to="/fillup/new?scan=1">פתיחת סורק התדלוק</Link></header>
      <WindowCoverage window={window} days={days} maximum={LIMIT} />
      <p className="oc-note"><NumericText>{`${int(cloud.length)} ניסיונות עם דיווח על שלב Gemini מתוך ${int(rows.length)} דגימות שנקלטו`}</NumericText>. זה אינו מספר בקשות API. התאמה לשמירה אינה אימות מול התמונה ואינה מוכיחה שההצעה הוחלה.</p>
      <div className="oc-gemini-tiles">{outcomes.map(([label, matches]) => <div key={label}><span>{label}</span>{count(label, matches)}</div>)}</div>
    </section>
    <section className="oc-panel"><header><h2>שלבי הענן לפי צג</h2></header><div className="oc-table-scroll"><table className="oc-table">
      <thead><tr><th scope="col">צג</th><th scope="col">נמסר</th><th scope="col">הוצע בלבד / ישן</th><th scope="col">ללא תשובה</th><th scope="col">בדיקה מקדימה</th></tr></thead>
      <tbody>{(['odometer', 'pump'] as const).map(kind => <tr key={kind}><th scope="row">{KIND[kind]}</th>
        {([['delivered','נמסר'], ['offered','הוצע בלבד או דיווח ישן'], ['miss','ללא תשובה'], ['preflight','בדיקה מקדימה']] as const).map(([stage, label]) =>
          <td key={stage}>{count(KIND[kind] + ' · ' + label, rows.filter(row => row.kind === kind && cloudClass(row) === stage))}</td>)}</tr>)}</tbody></table></div></section>
    {filter && <section className="oc-panel"><header><h2>{filter.label}</h2></header><div className="oc-table-scroll"><table className="oc-table">
      <caption>עד 30 הניסיונות האחרונים בבחירה</caption>
      <thead><tr><th scope="col">תאריך</th><th scope="col">צג</th><th scope="col">מקור</th><th scope="col">גרסת מנוע</th><th scope="col">תוצאת ניסיון</th><th scope="col">פרטים</th></tr></thead>
      <tbody>{filter.matches.slice(0, 30).map(row => <tr key={row.id}><td>{dayMonthShort(row.createdAt)}</td>
        <td>{KIND[row.kind]}</td><td>{SOURCE[row.source]}</td><td>{row.engine || '—'}</td><td>{attemptNames[attemptClass(row)]}</td>
        <td><Link className="oc-link" to={'/admin?tab=scan&days='+days+'&sample='+encodeURIComponent(row.id)}>לחקירה</Link></td></tr>)}
    </tbody></table></div></section>}
  </>;
}

function Row({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return <div className="admin-data-row"><span>{label}</span><span className="admin-scan-value"><Num>{value}</Num>{detail ? <small><NumericText>{detail}</NumericText></small> : null}</span></div>;
}
function Breakdown({ title, groups }: { title: string; groups: { label: string; report: ReturnType<typeof adminScanReport> }[] }) {
  return <section className="oc-panel oc-scan-breakdown" aria-label={title}>
    <header><h2>{title}</h2></header>
    <div className="oc-table-scroll"><table className="oc-table">
      <thead><tr><th scope="col">קבוצה</th><th scope="col">ניסיונות</th><th scope="col">אוטומטית</th><th scope="col">באישור</th><th scope="col">ללא מסירה</th><th scope="col">ישן / לא מסווג</th></tr></thead>
      <tbody>{groups.map(({label, report:r}) => <tr key={label}><th scope="row"><NumericText>{label}</NumericText></th><td><Num>{int(r.total)}</Num></td><td><Num>{int(r.attempts.automatic)}</Num></td><td><Num>{int(r.attempts.confirmed)}</Num></td><td><Num>{int(r.attempts.manual+r.attempts.failed+r.attempts.cancelled)}</Num></td><td><Num>{int(r.attempts.legacy+r.attempts.unknown)}</Num></td></tr>)}</tbody>
    </table></div>
  </section>;
}

/** One failed attempt: what was read, what was saved, and (on request) the rows the engine saw. */
function Problem({ row, investigation = false }: { row: ScanSampleRow; investigation?: boolean }) {
  const [pictures, setPictures] = useState<Picture[] | null | 'none' | 'unavailable'>(null), [loading, setLoading] = useState(false);
  function show() {
    setLoading(true);
    void getDoc(doc(db, 'scanImages', row.id)).then(s => {
      const d = s.data(), valid = (p: unknown): p is Picture => !!p && typeof (p as Picture).jpeg === 'string' && /^[A-Za-z0-9+/=]+$/.test((p as Picture).jpeg);
      const list = [...(Array.isArray(d?.strips) ? d.strips : []), d?.thumb].filter(valid);
      setPictures(list.length ? list : 'none');
    }).catch(() => setPictures('unavailable')).finally(() => setLoading(false));
  }
  return <div className="admin-scan-problem">
    <div><strong>{investigation ? (PLATFORM[row.platform] ?? row.platform) : attemptNames[attemptClass(row)]} · {KIND[row.kind]}</strong><small><NumericText>{`${dayMonthShort(row.createdAt)} · ${SOURCE[row.source]} · ניסיון ${row.attempt} · ${row.appVersion}`}</NumericText></small></div>
    <p>נשמר <Num>{row.final ?? '—'}</Num>{offeredReading(row) ? <> · {row.evidence?.response==='confirmed'?'אושר':row.evidence?.offered ? 'הוצע' : row.outcome === 'read' ? 'הוצג בדיווח ישן' : 'ניחוש'} <Num>{offeredReading(row)}</Num></> : null}{row.confidence != null ? <> · ביטחון <Num>{num(row.confidence, 2)}</Num></> : null}</p>
    {investigation && row.evidence?.recognition==='read' && row.evidence.decision==='hold' && !row.evidence.offered &&
      <small>המנוע המקומי זיהה ערך והמתין לקריאה נוספת. לא הוצגה הצעה.</small>}
    {investigation && <small>{row.evidence ? [row.evidence.capture,row.evidence.recognition,row.evidence.decision,row.evidence.reason,row.evidence.delivery,row.evidence.response,row.evidence.stage,
      ...(row.provenance?[row.provenance.total,row.provenance.liters,row.provenance.price,row.provenance.odometer]:[])].join(' · ') : 'רשומה ישנה · מקור הערכים אינו ידוע'}</small>}
    {pictures === null ? <button type="button" className="admin-link" disabled={loading} onClick={show}>{loading ? 'טוענים…' : 'הצגת מה שהמנוע ראה'}</button>
      : pictures === 'none' ? <small>לא נשמרו קטעים לניסיון הזה.</small>
      : pictures === 'unavailable' ? <small>לא ניתן לקרוא את קטעי התמונה כרגע.</small>
      : <div className="admin-scan-pictures">{pictures.map((p, i) => <img key={i} src={`data:image/jpeg;base64,${p.jpeg}`} width={p.w} height={p.h} alt={p.text ? `שורה שנקראה כ־${p.text}` : 'תמונה מוקטנת של הצילום'} />)}</div>}
  </div>;
}
