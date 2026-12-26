import { useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Button } from '../components/Button';
import {
  ArchiveIcon, BellIcon, CalendarIcon, ChartIcon, CheckIcon, CloudIcon, CoinIcon, DocumentIcon,
  GaugeIcon, GoogleMark, HomeIcon, ListIcon, LogoutIcon, MessageIcon, RefreshIcon, ShieldIcon,
  SlidersIcon, TabPumpIcon, ToolsIcon, UploadIcon, UsersIcon, WifiIcon,
} from '../components/icons';
import {
  JOBS, productReports, loadScheduledJobs, loadJourney, loadOperations, loadSystem, TANK_CLOUD, TANK_FIREBASE, TANK_GITHUB, TANK_HOSTING,
  type GithubRun, type OperationsSnapshot, type JourneySnapshot, type Source,
} from '../lib/adminOperations';
import { getConsoleAccess, getConsoleTelemetry, getDeliveryReport, type ConsoleProbe, type ConsoleTelemetry } from '../lib/ownerConsole';
import { num } from '../lib/format';
import { AdminJourney } from '../components/admin/AdminOperations';
import { ScanAccuracy } from '../components/admin/ScanAccuracy';
import { RecentScanOverview } from '../components/admin/ScanOverview';
import { Admin, OwnerFeedbackSummary, type AdminSection } from './Admin';
import '../owner-console.css';

const groups = [
  { name: 'מצב', links: [
    { id: 'overview', label: 'מצב כללי', icon: HomeIcon, intro: 'סטטוס התשתית ופעילות אחרונה במקום אחד' },
    { id: 'monitor', label: 'ניטור שירותים', icon: WifiIcon, intro: 'בדיקות זמינות מדוגמות מהשרת וקריאות בזמן אמת' },
    { id: 'speed', label: 'מהירות', icon: GaugeIcon, intro: 'זמני תגובה של השירותים וביצועי Firestore' },
  ] },
  { name: 'טנק מלא במספרים', links: [
    { id: 'journey', label: 'הצטרפות וסנכרון', icon: ChartIcon, intro: 'הדרך מהכניסה לפעולה הראשונה ושמירת רשומות במכשיר ובשרת' },
    { id: 'stats', label: 'סטטיסטיקות', icon: ChartIcon, intro: 'חשבונות, רכבים, רשומות יומן וצריכת דלק' },
    { id: 'api', label: 'קריאות API ותעבורה', icon: ListIcon, intro: 'קריאות לשירותי Google, קודי תשובה ותעבורת האתר' },
    { id: 'costs', label: 'הוצאות רכב', icon: CoinIcon, intro: 'סיכומי הוצאות חודשיים שפורסמו באפליקציה' },
  ] },
  { name: 'נתונים', links: [
    { id: 'inventory', label: 'דפדוף בנתונים', icon: DocumentIcon, intro: 'אוספי המערכת ומספר הרשומות בכל אוסף' },
    { id: 'users', label: 'אנשים והרשאות', icon: UsersIcon, intro: 'חיפוש חשבונות ועיון בפרופילים ובסיכומים שפורסמו' },
    { id: 'data', label: 'מחירי דלק ותחנות', icon: TabPumpIcon, intro: 'מחירים מפוקחים, מקורות ותקינות קטלוג התחנות' },
    { id: 'gemini', label: 'תוצאות Gemini', icon: GaugeIcon, intro: 'הצעות קריאה של מד הקילומטרים והמשאבה מתוך דגימות הסריקה ששותפו' },
    { id: 'scan', label: 'תוצאות סריקות', icon: GaugeIcon, intro: 'מסירה, תוצאות שמירה, כיסוי דיווח וחקירת ניסיונות' },
    { id: 'feedback', label: 'משוב משתמשים', icon: MessageIcon, intro: 'הודעות מהאפליקציה ומעקב אחר הטיפול' },
    { id: 'import', label: 'ייבוא וייצוא', icon: UploadIcon, intro: 'כלי העברת הנתונים לחשבון באפליקציה' },
    { id: 'backups', label: 'גיבויים', icon: ArchiveIcon, intro: 'גיבויים מנוהלים בפרויקט וכלי השחזור של Firebase' },
  ] },
  { name: 'שליחה ותזמון', links: [
    { id: 'delivery', label: 'התראות ושליחה', icon: BellIcon, intro: 'מצב השליחה המתוזמנת ומעקב אחר ריצות' },
    { id: 'jobs', label: 'משימות מתוזמנות', icon: CalendarIcon, intro: 'מועד ותוצאה של ריצות תחזוקה ברקע' },
    { id: 'github', label: 'GitHub ופריסות', icon: CloudIcon, intro: 'קוד, משימות CI, בקשות מיזוג וקריאות פתוחות' },
  ] },
  { name: 'גישה ואבטחה', links: [
    { id: 'services', label: 'שירותים והגדרות', icon: SlidersIcon, intro: 'מערכות ותלויות שמשרתות את האפליקציה' },
    { id: 'keys', label: 'גישה ל־API', icon: ShieldIcon, intro: 'זהויות והרשאות של הספקים המחוברים' },
    { id: 'actions', label: 'בדיקות תפעול', icon: ToolsIcon, intro: 'בדיקות קריאה ופתיחת כלי הספקים' },
    { id: 'security', label: 'אבטחה ויומנים', icon: ShieldIcon, intro: 'אימות הבעלים, כללי גישה ועיון ביומני ענן' },
  ] },
] as const;

type Tab = typeof groups[number]['links'][number]['id'];
const tabs = groups.flatMap(group => group.links.map(link => ({ ...link, group: group.name })));
const primaryNav: { name: string; items: [Tab, string][] }[] = [
  { name: 'סקירה', items: [['overview', 'מצב כללי'], ['monitor', 'שירותים ותשתית'], ['stats', 'שימוש במוצר']] },
  { name: 'עבודה שוטפת', items: [['scan', 'סריקות'], ['data', 'מחירים ותחנות'], ['feedback', 'משוב'], ['users', 'חשבונות']] },
  { name: 'ניהול', items: [['jobs', 'תפעול'], ['security', 'גישה ואבטחה']] },
];
const workspaces: { main: Tab; name: string; links: [Tab, string][] }[] = [
  { main: 'monitor', name: 'שירותים ותשתית', links: [['monitor', 'זמינות וביצועים'], ['speed', 'מהירות'], ['api', 'קריאות API ותעבורה'], ['actions', 'בדיקות תפעול']] },
  { main: 'stats', name: 'שימוש במוצר', links: [['stats', 'פעילות וסיכומים'], ['journey', 'הצטרפות וסנכרון'], ['costs', 'הוצאות רכב']] },
  { main: 'scan', name: 'סריקות', links: [['scan', 'ניסיונות ותוצאות'], ['gemini', 'תוצאות Gemini']] },
  { main: 'jobs', name: 'תפעול', links: [['jobs', 'משימות וריצות'], ['delivery', 'שליחת התראות'], ['backups', 'גיבויים'], ['github', 'GitHub ופריסות']] },
  { main: 'security', name: 'גישה ואבטחה', links: [['security', 'אבטחה ויומנים'], ['keys', 'גישה ל־API']] },
];
const href = (id: Tab) => id === 'overview' ? '/admin' : `/admin?tab=${id}`;
const product: Partial<Record<Tab, AdminSection>> = {
  stats: 'overview', costs: 'costs', users: 'users', data: 'data', scan: 'scan', feedback: 'feedback', api: 'api', github: 'github',
};
const timeFormat = new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', dateStyle: 'short', timeStyle: 'short' });
const date = (value: number | string | null | undefined) => {
  const time = typeof value === 'string' ? Date.parse(value) : value;
  return typeof time === 'number' && Number.isFinite(time) ? timeFormat.format(time) : '—';
};
const numeric = (n: number | null | undefined) => n == null ? '—' : num(n, 0);
const ms = (n: number | null | undefined) => n == null ? '—' : `${num(n, 0)} מ״ש`;
const HOUR = 3_600_000;

function Brand() {
  return <span className="oc-brand"><span className="oc-logo"><TabPumpIcon size={23} /></span><span><strong>טנק מלא</strong><small>קונסולת הבעלים</small></span></span>;
}

function Entry({ children }: { children: ReactNode }) {
  return <main dir="rtl" className="oc-entry"><section className="oc-entry-card"><Brand />{children}<Link to="/">לאפליקציית טנק מלא</Link></section></main>;
}

export function OwnerConsole() {
  const { user, claimsLoaded, isAdmin, signIn, signOutUser, signingIn, error } = useAuth();
  const [authorization, setAccess] = useState<{ uid: string; result: 'allowed' | 'blocked' | 'unavailable' }>();
  const access = authorization?.uid === user?.uid ? authorization?.result : undefined;
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!user || !claimsLoaded || !isAdmin) return;
    let active = true;
    void getConsoleAccess(user.uid).then(
      allowed => { if (active) setAccess({ uid: user.uid, result: allowed ? 'allowed' : 'blocked' }); },
      (cause: { code?: string }) => {
        if (active) setAccess({ uid: user.uid, result: cause.code === 'permission-denied' ? 'blocked' : 'unavailable' });
      },
    );
    return () => { active = false; };
  }, [user, claimsLoaded, isAdmin, attempt]);

  if (!user) return <Entry>
    <h1>כניסה לקונסולת הבעלים</h1><p>הכניסה מיועדת לחשבון Google של בעל המערכת.</p>
    <Button full loading={signingIn} onClick={() => void signIn()}><GoogleMark /> כניסה עם Google</Button>
    {error ? <p role="alert">{error}</p> : null}
  </Entry>;
  if (!claimsLoaded || (isAdmin && !access)) return <Entry><h1>בודקים הרשאה</h1><p role="status">מאמתים את חשבון הבעלים מול השרת…</p></Entry>;
  if (!isAdmin || access !== 'allowed') return <Entry>
    <h1>{access === 'unavailable' ? 'בדיקת ההרשאה נכשלה' : 'הגישה שמורה לבעלים'}</h1>
    <p>{access === 'unavailable' ? 'אפשר לנסות שוב כשהחיבור חוזר.' : 'כדי לפתוח את הקונסולה יש להיכנס עם חשבון Google של מני וינר.'}</p>
    {access === 'unavailable' ? <Button full onClick={() => { setAccess(undefined); setAttempt(n => n + 1); }}>ניסיון נוסף</Button> : null}
    <Button full variant="secondary" onClick={() => void signOutUser()}>יציאה להחלפת חשבון</Button>
  </Entry>;
  return <Console key={user.uid} operator={user.displayName || 'מני וינר'} onSignOut={() => void signOutUser()} />;
}

function Console({ operator, onSignOut }: { operator: string; onSignOut: () => void }) {
  const [params] = useSearchParams();
  const requested = params.get('tab') === 'system' ? 'monitor' : params.get('tab');
  const tab = tabs.find(item => item.id === requested) ?? tabs[0];
  const section = product[tab.id];
  const [revision, setRevision] = useState(0);
  const [viewedAt, setViewedAt] = useState(() => Date.now());
  const [search, setSearch] = useState('');
  const query = search.trim().toLocaleLowerCase();
  const workspace = workspaces.find(area => area.links.some(([id]) => id === tab.id));
  const matches = tabs.filter(item => {
    const labels = [...primaryNav.flatMap(group => group.items), ...workspaces.flatMap(area => area.links)]
      .filter(([id]) => item.id === id).map(([, label]) => label);
    return [item.label, item.id, item.intro, ...labels].join(' ').toLocaleLowerCase().includes(query);
  });
  function navLink(id: Tab, label: string, active: boolean) {
    const item = tabs.find(entry => entry.id === id)!;
    return <Link key={id} to={href(id)} aria-current={active ? 'page' : undefined} onClick={() => setSearch('')}>
      <item.icon size={17} />{label}
    </Link>;
  }

  return <div className="oc-layout" dir="rtl">
    <aside className="oc-side">
      <Link to="/admin" className="oc-brand-link"><Brand /></Link>
      <div className="oc-nav-search"><label htmlFor="oc-search">חיפוש מדור</label>
        <input id="oc-search" type="search" placeholder="שם או נושא" autoComplete="off" value={search} onChange={event => setSearch(event.target.value)} />
      </div>
      <nav className="oc-nav" aria-label={query ? 'תוצאות חיפוש במדורים' : 'מדורי הקונסולה'}>
        {query ? <div className="oc-nav-group">{matches.map(item => navLink(item.id, item.label, item.id === tab.id))}
          {matches.length === 0 && <p role="status">לא נמצא מדור מתאים.</p>}</div> : <>
          {primaryNav.map(group => <div key={group.name} className="oc-nav-group"><span>{group.name}</span>
            {group.items.map(([id, label]) => navLink(id, label, id === (workspace?.main ?? tab.id)))}
          </div>)}
          <details className="oc-tools" key={tab.id} open={tab.id === 'inventory' || tab.id === 'services'}><summary>כלי עזר</summary>
            {navLink('inventory', 'קטלוג האוספים', tab.id === 'inventory')}
            {navLink('services', 'מדריך השירותים', tab.id === 'services')}
          </details>
        </>}
      </nav>
      <footer className="oc-side-footer">
        <Link to={href('import')}>החשבון שלי · ייבוא וייצוא</Link><Link to="/">לאפליקציה</Link>
        <div><span className="oc-avatar"><ShieldIcon size={17} /></span><span><strong>{operator}</strong><small>בעלים מאומת</small></span><button type="button" aria-label="יציאה מחשבון הבעלים" onClick={onSignOut}><LogoutIcon size={18} /></button></div>
      </footer>
    </aside>
    <main className="oc-main">
      <div className="oc-topbar"><span>קונסולת הבעלים / {workspace?.name ?? tab.group}</span>
        <time>{new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jerusalem' }).format(viewedAt)}</time>
      </div>
      <header className="oc-header">
        <div><h1>{tab.label}</h1><p>{tab.intro}</p></div>
        <button type="button" className="oc-button" onClick={() => { setViewedAt(Date.now()); setRevision(n => n + 1); }}><RefreshIcon size={16} /> רענון</button>
      </header>
      <div key={tab.id} className={`oc-content oc-content--${tab.id}`}>
        {workspace && <nav className="oc-reports" aria-label={workspace.name}>{workspace.links.map(([id, label]) =>
          <Link key={id} to={href(id)} aria-current={tab.id === id ? 'page' : undefined}>{label}</Link>)}</nav>}
        {tab.id === 'journey' ? <div className="tm-admin"><div className="admin-page"><AdminJourney revision={revision} dedicated /></div></div> :
          tab.id === 'gemini' ? <ScanAccuracy key={revision} gemini /> : section ? <Admin key={revision} section={section} /> : <ConsoleView tab={tab.id} revision={revision} />}
      </div>
    </main>
  </div>;
}

function Panel({ title, meta, children }: { title: string; meta?: ReactNode; children: ReactNode }) {
  return <section className="oc-panel"><header><h2>{title}</h2>{meta ? <span>{meta}</span> : null}</header>{children}</section>;
}
function External({ href, children }: { href: string; children: ReactNode }) {
  return <a className="oc-link" href={href} target="_blank" rel="noreferrer">{children}</a>;
}
function Rows({ rows }: { rows: { label: string; detail?: ReactNode; value?: ReactNode }[] }) {
  return <dl className="oc-rows">{rows.map(({ label, detail, value }) => <div key={label}><dt>{label}{detail ? <small>{detail}</small> : null}</dt><dd>{value ?? '—'}</dd></div>)}</dl>;
}
function State({ tone, children }: { tone: 'ok' | 'bad' | 'neutral'; children: ReactNode }) {
  return <span className="oc-state" data-tone={tone}><i />{children}</span>;
}
function Figure({ label, value }: { label: string; value: ReactNode }) {
  return <div><bdi>{value}</bdi><span>{label}</span></div>;
}

const destinations = {
  hosting: `${TANK_FIREBASE}/hosting/sites`,
  firestore: `${TANK_FIREBASE}/firestore/usage`,
  auth: `${TANK_FIREBASE}/authentication/users`,
  backups: `${TANK_CLOUD}/firestore/databases?project=tank-malle`,
  iam: `${TANK_CLOUD}/iam-admin/iam?project=tank-malle`,
  credentials: `${TANK_CLOUD}/apis/credentials?project=tank-malle`,
  logs: `${TANK_CLOUD}/logs/query?project=tank-malle`,
  metrics: `${TANK_CLOUD}/monitoring/metrics-explorer?project=tank-malle`,
  rules: `${TANK_FIREBASE}/firestore/rules`,
  health: 'https://status.firebase.google.com/',
};

const collectionNames: Record<string, [string, Tab]> = {
  users: ['פרופילים', 'users'],
  userSummaries: ['סיכומי רכב שפורסמו', 'stats'],
  feedback: ['משוב', 'feedback'],
  scanSamples: ['דגימות סריקה', 'scan'],
  benchmarks: ['השוואות צריכה', 'stats'],
  costBenchmarks: ['השוואות עלויות', 'costs'],
  stationPriceAggregates: ['מחירי תחנות קהילתיים', 'data'],
  appConfig: ['תצורת אפליקציה', 'services'],
};

type LiveChecks = Awaited<ReturnType<typeof readChecks>>;
async function readChecks(signal: AbortSignal) {
  const sources = loadSystem(signal);
  const [hosting, firestore, registry] = await Promise.all([sources.hosting, sources.firestore, sources.registry]);
  return { hosting, firestore, registry };
}

function useDiagnostics(revision: number, needsChecks: boolean, needsInventory: boolean, needsMetrics: boolean) {
  const [checks, setChecks] = useState<{ revision: number; value: LiveChecks }>();
  const [telemetry, setTelemetry] = useState<{ revision: number; value: ConsoleTelemetry | null }>();
  const [operations, setOperations] = useState<{ revision: number; value: Source<OperationsSnapshot> }>();
  const [journey, setJourney] = useState<{ revision: number; value: Source<JourneySnapshot> }>();
  const [jobs, setJobs] = useState<{ revision: number; value: Source<GithubRun[]> }>();
  useEffect(() => {
    const controller = new AbortController();
    const current = () => !controller.signal.aborted;
    if (needsChecks) void readChecks(controller.signal).then(value => { if (current()) setChecks({ revision, value }); });
    if (needsInventory) void getConsoleTelemetry().catch(() => null).then(value => { if (current()) setTelemetry({ revision, value }); });
    if (needsMetrics) {
      void loadOperations(controller.signal).then(value => { if (current()) setOperations({ revision, value }); });
      void loadJourney(controller.signal).then(value => { if (current()) setJourney({ revision, value }); });
      void loadScheduledJobs(controller.signal).then(value => { if (current()) setJobs({ revision, value }); });
    }
    return () => controller.abort();
  }, [revision, needsChecks, needsInventory, needsMetrics]);
  const op = operations?.revision === revision ? operations.value : undefined;
  return { checks: checks?.revision === revision ? checks.value : undefined,
    telemetry: telemetry?.revision === revision ? telemetry.value : undefined,
    operations: op?.status === 'ok' ? op.value : op ? null : undefined,
    journey: journey?.revision === revision ? journey.value : undefined,
    jobs: jobs?.revision === revision ? jobs.value : undefined };
}

function LiveRows({ checks }: { checks: LiveChecks | undefined }) {
  const status = (source: LiveChecks[keyof LiveChecks] | undefined) => !source ? <State tone="neutral">בודק</State>
    : source.status === 'ok' ? <State tone="ok">{ms(source.value.ms)}</State>
    : source.status === 'disabled' ? <State tone="neutral">לא מופעל</State>
    : <State tone="bad">הבדיקה לא עברה</State>;
  const hosting = checks?.hosting;
  const config = checks?.firestore.status === 'ok' ? checks.firestore.value.value : null;
  const fails = config?.lastFailure && config.lastFailure >= (config.lastSuccess ?? 0);
  return <Rows rows={[
    { label: 'Firebase Hosting', detail: hosting?.status === 'ok' ? <>גרסה <bdi>{hosting.value.value.version}</bdi> · <bdi>{hosting.value.value.commit.slice(0, 8)}</bdi></> : 'הגרסה שמוגשת לאתר', value: status(hosting) },
    { label: 'Cloud Firestore', detail: 'קריאת תצורת המחירים מהשרת', value: status(checks?.firestore) },
    { label: 'מרשם הרכב · data.gov.il', detail: 'בדיקה ללא מספר רישוי', value: status(checks?.registry) },
    { label: 'משימת מחירי דלק', detail: `הצלחה אחרונה · ${date(config?.lastSuccess)}`, value: fails ? <State tone="bad">נכשלה</State> : config?.lastSuccess ? <State tone="ok">הצליחה</State> : <State tone="neutral">אין דיווח</State> },
  ]} />;
}

function Health({ telemetry, checks, operations, journey, jobs }: ReturnType<typeof useDiagnostics>) {
  const [openedAt] = useState(() => Date.now());
  const now = telemetry?.checkedAt ?? 0;
  const recent = (telemetry?.probes ?? []).filter(probe => probe.at >= now - 24 * HOUR);
  const passed = recent.filter(probe => probe.hostingMs !== null).length;
  const main = checks?.hosting;
  const core = checks && [checks.hosting, checks.firestore];
  const ok = core?.every(source => source.status === 'ok');
  const callCount = operations?.metrics.calls.status === 'ok' ? operations.metrics.calls.days?.at(-1) : null;
  const problems: { label: string; target: Tab }[] = [];
  if (checks) {
    for (const [id, label] of [['hosting', 'אתר האפליקציה'], ['firestore', 'תצורת Firestore'], ['registry', 'מרשם הרכב']] as const) {
      if (checks[id].status !== 'ok' && checks[id].status !== 'disabled')
        problems.push({ label: label + ' · הבדיקה מהמכשיר לא הושלמה', target: 'monitor' });
    }
  }
  if (telemetry === null) problems.push({ label: 'דגימת השרת אינה זמינה', target: 'monitor' });
  else if (now && openedAt - now > 12 * HOUR) problems.push({ label: 'דגימת השרת האחרונה בת יותר מ־12 שעות', target: 'monitor' });
  const config = checks?.firestore.status === 'ok' ? checks.firestore.value.value : null;
  if (config?.lastFailure && config.lastFailure >= (config.lastSuccess ?? 0))
    problems.push({ label: 'עדכון מחירי הדלק האחרון נכשל', target: 'jobs' });
  else if (config?.hasConfig && config.lastSuccess && openedAt - config.lastSuccess > 6 * HOUR)
    problems.push({ label: 'עדכון מחירים מוצלח אחרון לפני יותר מ־6 שעות', target: 'data' });
  else if (config && !config.hasConfig) problems.push({ label: 'תצורת מחירי דלק חסרה', target: 'data' });
  const jobRows = jobs?.status === 'ok' ? jobs.value : null;
  if (jobRows) for (const job of JOBS) {
    const latest = jobRows.find(run => run.path === '.github/workflows/' + job.file);
    if (latest?.conclusion === 'failure' && job.file !== 'fuel-prices.yml') problems.push({ label: job.title + ' · ריצה אחרונה נכשלה', target: 'jobs' });
    const at = latest ? Date.parse(latest.run_started_at) : NaN;
    const window = job.file === 'fuel-prices.yml' ? 6 : job.file === 'admin-operations.yml' ? 12 : 36;
    if (Number.isFinite(at) && openedAt - at > window * HOUR) problems.push({ label: job.title + ' · לא נצפתה ריצה עדכנית', target: 'jobs' });
  }
  const j = journey?.status === 'ok' ? journey.value : null;
  if (j && openedAt - j.collectedAt > 12 * HOUR) problems.push({ label: 'דוח שימוש וסנכרון לא עודכן ב־12 שעות', target: 'journey' });
  if (operations && openedAt - operations.collectedAt > 12 * HOUR) problems.push({ label: 'דוח עומס השירותים לא עודכן ב־12 שעות', target: 'api' });
  return <>
    <section className="oc-health" data-health={core ? (ok ? 'ok' : 'bad') : 'pending'}>
      <div className="oc-health-title"><span>{ok ? <CheckIcon size={24} /> : <WifiIcon size={24} />}</span><div><h2>{core ? (ok ? 'השירותים המרכזיים זמינים' : 'נדרשת בדיקה') : 'בודקים זמינות'}</h2><p>{main?.status === 'ok' ? <>גרסה <bdi>{main.value.value.version}</bdi> · <bdi>{main.value.value.commit.slice(0, 8)}</bdi></> : 'Firebase Hosting ו־Firestore'}</p></div></div>
      <div className="oc-uptime">
        <span>בדיקות Hosting · 24 שעות לפני האיסוף האחרון</span>
        <div aria-label={recent.length ? `${passed} מתוך ${recent.length} בדיקות עברו` : 'אין דגימות זמינות'} role="img">
          {recent.length ? recent.map(probe => <i key={probe.at} data-result={probe.hostingMs !== null ? 'ok' : 'bad'} title={`${date(probe.at)} · ${ms(probe.hostingMs)}`} />) : <i data-result="empty" />}
        </div>
        <small>{recent.length ? `${passed} מתוך ${recent.length} בדיקות עברו` : 'ממתין לדגימה ראשונה'} · {date(now || null)}</small>
      </div>
      <div className="oc-figures"><Figure label="בקשות API ביממה" value={numeric(callCount)} /><Figure label="Hosting · זמן תגובה" value={main?.status === 'ok' ? ms(main.value.ms) : '—'} /></div>
    </section>
    <Panel title="דורש בדיקה" meta={checks && telemetry !== undefined && journey && jobs ? `${problems.length} חריגות בדיווחים שהתקבלו` : undefined}>
      {problems.length > 0 ? <Rows rows={problems.map(({ label, target }) => ({ label, value: <Link className="oc-link" to={href(target)}>לפרטים</Link> }))} />
        : <p className="oc-note" role="status">{checks && telemetry !== undefined ? 'לא נמצאו חריגות בדיווחים שהתקבלו.' : 'בודקים את מצב השירותים…'}</p>}
      <p className="oc-note">כיסוי: בדיקות שירותים {checks ? 'התקבלו' : 'ממתין'} · דוח שימוש {journey?.status === 'ok' ? 'התקבל' : journey ? 'לא זמין' : 'ממתין'} · ריצות GitHub {jobs?.status === 'ok' ? 'התקבלו' : jobs ? 'לא זמינות' : 'ממתין'}. מקור חסר אינו מעיד שהכול תקין.</p>
    </Panel>
    <ProductPulse journey={journey} telemetry={telemetry} />
    <RecentScanOverview />
    <div className="oc-overview">
      <Panel title="פעילות אחרונה">
        <Rows rows={[
          { label: 'בדיקת שירותים מהשרת', at: telemetry?.checkedAt, target: 'monitor' as const },
          { label: 'איסוף מדדי שימוש', at: j?.collectedAt, target: 'journey' as const },
          { label: 'איסוף מדדי עומס', at: operations?.collectedAt, target: 'api' as const },
          { label: 'עדכון מחירי הדלק', at: config?.lastSuccess, target: 'data' as const },
        ].filter(item => item.at).sort((a,b) => Number(b.at) - Number(a.at)).map(item => ({
          label: item.label, detail: date(item.at), value: <Link className="oc-link" to={href(item.target)}>לפרטים</Link>,
        }))} />
        {!telemetry?.checkedAt && !j?.collectedAt && !operations?.collectedAt && !config?.lastSuccess && <p className="oc-note">טרם התקבלה פעילות להצגה.</p>}
      </Panel>
      <OwnerFeedbackSummary />
    </div>
    <div className="oc-overview">
      <Panel title="בדיקת השירותים" meta={<Link className="oc-link" to="/admin?tab=monitor">לניטור מלא</Link>}><LiveRows checks={checks} /></Panel>
      <Panel title="תמונת שימוש" meta={operations?.end ? date(operations.end) : undefined}><div className="oc-figures oc-figures--wide">

        <Figure label="קריאות מסמכים בחלון האחרון" value={numeric(operations?.metrics.reads.status === 'ok' ? operations.metrics.reads.days?.at(-1) : null)} /><Figure label="כתיבות מסמכים בחלון האחרון" value={numeric(operations?.metrics.writes.status === 'ok' ? operations.metrics.writes.days?.at(-1) : null)} />
      </div></Panel>
      <Panel title="בדיקות שרת אחרונות" meta={<Link className="oc-link" to="/admin?tab=monitor">היסטוריה</Link>}><ProbeTable probes={telemetry?.probes.slice(-6)} /></Panel>
      <Panel title="תפעול שוטף"><Rows rows={[
        { label: 'גרסאות וקוד', value: <Link className="oc-link" to="/admin?tab=github">GitHub ופריסות</Link> },
        { label: 'ריצות רקע', value: <Link className="oc-link" to="/admin?tab=jobs">משימות מתוזמנות</Link> },
        { label: 'שימוש ב־Firestore', value: <External href={destinations.firestore}>פתיחה</External> },
        { label: 'לוגים', value: <External href={destinations.logs}>Cloud Logging</External> },
      ]} /></Panel>
    </div>
  </>;
}

function ProductPulse({ journey, telemetry }: { journey?: Source<JourneySnapshot>; telemetry?: ConsoleTelemetry | null }) {
  const [openedAt] = useState(() => Date.now());
  const data = journey?.status === 'ok' ? journey.value : null;
  function count(report: JourneySnapshot['operations'] | undefined, key: string) {
    const value = report?.status === 'ok' ? report.counts?.[key] : null;
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
  }
  const available = data?.operations?.status === 'ok';
  return <section className="oc-panel"><header><h2>פעילות מוצר וסנכרון</h2><Link className="oc-link" to={href('journey')}>לדוחות המלאים</Link></header>
    <p className="oc-note">7 ימים מלאים · מדידת GA4 בלבד{data ? ` · נאסף ${date(data.collectedAt)}` : journey ? ' · דוח לא זמין' : ' · טוענים דוח…'}{data && openedAt - data.collectedAt > 12 * HOUR ? ' · לא עדכני' : ''}</p>
    <div className="oc-scan-metrics">
      <Figure label="משתמשים במשפך שסיימו כניסה" value={numeric(count(data?.funnel,'signin_completed'))} />
      <Figure label="משתמשים במשפך שיצרו רכב ראשון" value={numeric(count(data?.funnel,'vehicle_created'))} />
      <Figure label="פעולות שנשמרו במכשיר" value={numeric(count(data?.operations,'write_local'))} />
      <Figure label="אישורי שרת" value={numeric(count(data?.operations,'write_synced'))} />
      <Figure label="אושרו לאחר דקה ומעלה" value={numeric(count(data?.operations,'write_synced_after_minute'))} />
      <Figure label="פתיחות מסך הרכב שסונכרנו" value={numeric(count(data?.ota,'car_dashboard_seen'))} />
      <Figure label="בקשות למפת תחנות שסונכרנו" value={numeric(count(data?.ota,'car_station_map_seen'))} />
      <Figure label="בקשות ניווט שסונכרנו" value={numeric(count(data?.ota,'car_station_navigated'))} />
      <Figure label="ניסיונות OTA שנכשלו" value={numeric(count(data?.ota,'ota_failed'))} />
      <Figure label="פתיחות ללא ערוץ OTA תואם" value={numeric(count(data?.ota,'ota_channel_missing'))} />
    </div>
    <p className="oc-note">אלה אירועים ומשתמשים שנמדדו במשפך, לא מספר משתמשים/רכבים פעילים. {available ? 'אישור שרת עשוי להתקבל ביום אחר, ולכן ההפרש בין הספירות אינו מספר התקלות.' : 'אין דיווח זמין על סנכרון.'}{data?.operations.limited || data?.funnel.limited || data?.ota?.limited ? ' הדוח חלקי.' : ''}</p>
    <p className="oc-note">דירוגים והתקנות דרך החנות מופיעים ב־<External href="https://play.google.com/console/">Google Play Console</External>. בדיקות זמינות העדכון נשארות במכשיר.</p>
    <p className="oc-note">ערוץ OTA חסר (404) אינו כשל בעדכון: ייתכן שטרם פורסם ערוץ למעטפת המותקנת. נספרים אירועים שנמדדו, לא מכשירים ייחודיים; מקף מציין שאין נתון זמין.</p>
    <p className="oc-note">מאגר החשבונות: {numeric(telemetry?.inventory.users)} פרופילים · {numeric(telemetry?.inventory.userSummaries)} סיכומי רכב שפורסמו{telemetry?.checkedAt ? ` · נאסף ${date(telemetry.checkedAt)}` : ''}. <Link className="oc-link" to={href('stats')}>סטטיסטיקות פעילות ורכב</Link></p>
  </section>;
}

function ProbeTable({ probes, showVersion = false }: { probes: ConsoleProbe[] | undefined; showVersion?: boolean }) {
  if (!probes?.length) return <p className="oc-empty">אין עדיין דגימות מהמשימה המתוזמנת.</p>;
  return <table className="oc-table"><thead><tr><th scope="col">מתי</th><th scope="col">Hosting</th><th scope="col">Firestore</th><th scope="col">מרשם רכב</th>{showVersion ? <th scope="col">גרסה</th> : null}</tr></thead>
    <tbody>{[...probes].reverse().map(probe => <tr key={probe.at}><td>{date(probe.at)}</td>{([probe.hostingMs, probe.firestoreMs, probe.registryMs]).map((value, i) =>
      <td key={i}><State tone={value === null ? 'bad' : 'ok'}>{value === null ? 'הבדיקה נכשלה' : ms(value)}</State></td>)}{showVersion ? <td><bdi>{probe.version ?? '—'}</bdi></td> : null}</tr>)}</tbody></table>;
}

function Latency({ telemetry }: { telemetry: ConsoleTelemetry | null | undefined }) {
  const data = telemetry?.latency;
  if (!data) return <p className="oc-empty">אין דגימות זמינות לחישוב האחוזונים.</p>;
  const max = Math.max(1, ...data.p95.map(value => value ?? 0));
  return <><p className="oc-note">החציון (P50) והאחוזון ה־95 (P95) של בקשות Firestore, בחלונות של 24 שעות.</p>
    <table className="oc-table oc-latency"><thead><tr><th scope="col">סוף החלון</th><th scope="col">P50</th><th scope="col">P95</th><th scope="col">זמן תגובה</th></tr></thead>
      <tbody>{data.p95.map((value, index) => <tr key={index}><td>{date(data.end - (6 - index) * 24 * HOUR)}</td><td>{ms(data.p50[index])}</td><td>{ms(value)}</td>
        <td><span className="oc-meter" aria-hidden="true"><i style={{ width: `${(value ?? 0) / max * 100}%` }} /></span></td></tr>)}</tbody></table>
  </>;
}

function DeliverySummary({ revision }: { revision: number }) {
  const [report, setReport] = useState<Awaited<ReturnType<typeof getDeliveryReport>>>();
  useEffect(() => {
    let current = true;
    void getDeliveryReport().then(value => { if (current) setReport(value); }, () => { if (current) setReport(null); });
    return () => { current = false; };
  }, [revision]);
  return <Panel title="תוצאות מסירה" meta={date(report?.checkedAt)}>
    <div className="oc-figures oc-figures--wide">
      <Figure label="מכשירים שנבדקו" value={numeric(report?.devices)} />
      <Figure label="הודעות התקבלו אצל ספק השליחה" value={numeric(report?.messages)} />
      <Figure label="ניסיונות שליחה שנכשלו" value={numeric(report?.failed)} />
      {report?.monthlyDelivery && <Figure label={`סיכומים חודשיים שהתקבלו ב־FCM בריצה האחרונה · ${report.monthlyDelivery.month}`} value={numeric(report.monthlyDelivery.messages)} />}
      {report?.monthlyDelivery && <Figure label="שליחות סיכום חודשי שנכשלו בריצה האחרונה" value={numeric(report.monthlyDelivery.failed)} />}
      {report?.priceDelivery && <Figure label={`עדכוני מחיר שהתקבלו אצל ספק השליחה · ${date(report.priceDelivery.checkedAt)}`} value={numeric(report.priceDelivery.messages)} />}
      <Figure label="כתובות לא תקפות שהוסרו" value={numeric(report?.removed)} />
    </div>
  </Panel>;
}

function Jobs({ revision, onlyPush }: { revision: number; onlyPush: boolean }) {
  const [runs, setRuns] = useState<GithubRun[] | null>();
  useEffect(() => {
    const controller = new AbortController();
    void loadScheduledJobs(controller.signal).then(result => {
      if (!controller.signal.aborted) setRuns(result.status === 'ok' ? result.value : null);
    });
    return () => controller.abort();
  }, [revision]);
  const jobs = onlyPush ? JOBS.filter(job => job.file === 'push-notifications.yml') : JOBS;
  return <Panel title={onlyPush ? 'ריצת השליחה האחרונה' : 'תזמון וריצות אחרונות'} meta={<External href={`${TANK_GITHUB}/actions`}>כל הריצות</External>}>
    <table className="oc-table"><thead><tr><th scope="col">משימה</th><th scope="col">תזמון</th><th scope="col">ריצה אחרונה</th><th scope="col">תוצאה</th><th scope="col">פרטים</th></tr></thead>
      <tbody>{jobs.map(job => {
        const run = runs?.find(row => row.path === `.github/workflows/${job.file}`);
        return <tr key={job.file}><td>{job.title}</td><td>{job.cadence}</td><td>{date(run?.run_started_at)}</td>
          <td>{run ? <State tone={run.conclusion === 'success' ? 'ok' : run.conclusion === 'failure' ? 'bad' : 'neutral'}>{run.conclusion === 'success' ? 'הצלחה' : run.conclusion === 'failure' ? 'נכשלה' : run.conclusion ?? 'בתהליך'}</State> : runs === undefined ? 'טוענים…' : runs === null ? 'GitHub לא זמין' : 'אין ריצה'}</td>
          <td><External href={`${TANK_GITHUB}/actions/${run ? `runs/${run.id}` : `workflows/${job.file}`}`}>פרטים</External></td></tr>;
      })}</tbody></table>
  </Panel>;
}

function ConsoleView({ tab, revision }: { tab: Tab; revision: number }) {
  const diagnostics = useDiagnostics(revision, ['overview', 'monitor', 'speed', 'actions'].includes(tab),
    ['overview', 'monitor', 'speed', 'inventory', 'backups'].includes(tab), tab === 'overview');
  const { telemetry, checks } = diagnostics;
  switch (tab) {
    case 'overview': return <Health key={revision} {...diagnostics} />;
    case 'monitor': return <>
      <Panel title="שימוש ובריאות האפליקציה"><Rows rows={productReports.map(({ label, detail, href }) =>
        ({ label, detail, value: <External href={href}>פתיחת הדוח</External> }))} /></Panel>
      <Panel title="בדיקה מהמכשיר הזה" meta={<External href={destinations.health}>סטטוס Firebase</External>}><LiveRows checks={checks} /></Panel>
      <Panel title="היסטוריית בדיקות מהשרת" meta="בדיקה כל 6 שעות"><ProbeTable probes={telemetry?.probes} showVersion /></Panel>
    </>;
    case 'speed': return <>
      <Panel title="זמני תגובה עכשיו"><LiveRows checks={checks} /></Panel>
      <Panel title="זמני תגובה של Firestore" meta={<External href={destinations.metrics}>Cloud Monitoring</External>}><Latency telemetry={telemetry} /></Panel>
    </>;
    case 'inventory': return <Panel title="אוספי האפליקציה" meta={date(telemetry?.checkedAt)}>
      <table className="oc-table"><thead><tr><th scope="col">אוסף</th><th scope="col">שם טכני</th><th scope="col">רשומות</th><th scope="col">פתיחה</th></tr></thead>
        <tbody>{Object.entries(collectionNames).map(([key, [title, section]]) => <tr key={key}><td>{title}</td><td><bdi>{key}</bdi></td><td>{numeric(telemetry?.inventory[key])}</td><td><Link className="oc-link" to={`/admin?tab=${section}`}>למדור</Link></td></tr>)}</tbody></table>
      <p className="oc-note">יומני רכב, קבלות ורשומות אישיות מפורטות זמינים רק לבעלי החשבונות.</p>
    </Panel>;
    case 'import': return <Panel title="קבצים ונתוני חשבון"><Rows rows={[
      { label: 'ייבוא תדלוקים', detail: 'ייבוא קובץ באמצעות האשף הקיים באפליקציה', value: <Link className="oc-link" to="/settings/import">לאשף הייבוא</Link> },
      { label: 'ייצוא נתוני חשבון', detail: 'הורדת נתוני החשבון ממסך ההגדרות', value: <Link className="oc-link" to="/account/data">להגדרות החשבון</Link> },
    ]} /></Panel>;
    case 'backups': return <Panel title="גיבויי Firestore מנוהלים" meta={<External href={destinations.backups}>ניהול ב־Google Cloud</External>}>
      {telemetry?.backups?.length ? <table className="oc-table"><thead><tr><th scope="col">נקודת גיבוי</th><th scope="col">תפוגה</th><th scope="col">מצב</th></tr></thead>
        <tbody>{telemetry.backups.map(item => <tr key={item.at}><td>{date(item.at)}</td><td>{date(item.expiresAt)}</td><td><bdi>{item.state}</bdi></td></tr>)}</tbody></table>
        : <p className="oc-empty">{telemetry?.backups ? 'הפרויקט אינו מדווח על גיבויים מנוהלים.' : 'פרטי הגיבויים אינם זמינים בקונסולה.'}</p>}
    </Panel>;
    case 'delivery': return <>
      <Jobs revision={revision} onlyPush />
      <DeliverySummary revision={revision} />
      <Panel title="ערוצי התראות"><Rows rows={[
        { label: 'Android · Firebase Cloud Messaging', detail: 'בקטגוריית סיכום התראות נשלחת הזמנה חודשית לרכב עם הוצאות מתועדות. הסכומים מוצגים רק באפליקציה.' },
        { label: 'Web Push', detail: 'מועדי טסט, ביטוח וטיפולים נשלחים לדפדפנים רשומים דרך משימת השליחה', value: <Link className="oc-link" to="/notifications">להתראות באפליקציה</Link> },
        { label: 'הגדרות במכשיר', detail: 'הסכמה לקבלת התראות והעדפות תזכורות', value: <Link className="oc-link" to="/account/notifications">להגדרות חשבון</Link> },
      ]} /></Panel>
    </>;
    case 'jobs': return <Jobs revision={revision} onlyPush={false} />;
    case 'services': return <Panel title="שירותי הפרויקט"><Rows rows={[
      { label: 'Firebase Hosting', detail: 'אתר ואפליקציית רשת', value: <External href={destinations.hosting}>גרסאות ופריסות</External> },
      { label: 'Cloud Firestore', detail: 'מסד נתונים מנוהל', value: <External href={destinations.firestore}>שימוש ומכסות</External> },
      { label: 'Firebase Authentication', detail: 'התחברות וחשבונות', value: <External href={destinations.auth}>ניהול חשבונות</External> },
      { label: 'GitHub Actions', detail: 'משימות אוטומטיות ובנייה', value: <Link className="oc-link" to="/admin?tab=jobs">למשימות</Link> },
      { label: 'Google Play Console', detail: 'גרסאות Android', value: <External href="https://play.google.com/console/">לניהול הפצה</External> },
    ]} /></Panel>;
    case 'keys': return <Panel title="אימות והרשאות לשירותים"><Rows rows={[
      { label: 'Firebase Authentication', detail: 'מזהה חשבון קבוע, Google מאומת והרשאת אדמין', value: <External href={destinations.auth}>חשבונות</External> },
      { label: 'Google Cloud API', detail: 'מפתחות SDK והרשאות ספקים מנוהלים בפרויקט', value: <External href={destinations.credentials}>ניהול מפתחות</External> },
      { label: 'חשבונות שירות', detail: 'הרשאות הסביבה המתוזמנת', value: <External href={destinations.iam}>Cloud IAM</External> },
    ]} /></Panel>;
    case 'actions': return <>
      <Panel title="בדיקות קריאה" meta="כפתור הרענון מריץ את הבדיקות שוב"><LiveRows checks={checks} /></Panel>
      <Panel title="כלי תפעול"><Rows rows={[
        { label: 'האתר המפורסם', value: <External href={TANK_HOSTING}>פתיחה</External> },
        { label: 'מדדי Google Cloud', value: <External href={destinations.metrics}>פתיחה</External> },
        { label: 'ריצות GitHub Actions', value: <External href={`${TANK_GITHUB}/actions`}>פתיחה</External> },
      ]} /></Panel>
    </>;
    case 'security': return <Panel title="גישה ויומני מערכת"><Rows rows={[
      { label: 'כניסה לקונסולה', detail: 'חשבון הבעלים אושר בקריאה מאובטחת מ־Firestore', value: <State tone="ok">מאומתת</State> },
      { label: 'כללי גישה למסד', value: <External href={destinations.rules}>כללי Firestore</External> },
      { label: 'בעלי הרשאות בפרויקט', value: <External href={destinations.iam}>הרשאות IAM</External> },
      { label: 'אירועי מערכת', value: <External href={destinations.logs}>עיון ב־Cloud Logging</External> },
    ]} /></Panel>;
    default: return null;
  }
}
