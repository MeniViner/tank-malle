import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import type { ThemeSetting, Units } from '../../lib/types';
import { GroupRow } from '../DesignPrimitives';
import { DeviceMeasurementSetting } from '../DeviceMeasurementSetting';
import { CameraIcon, CheckIcon, DocumentIcon, InfoIcon, PaletteIcon, UsersIcon } from '../icons';
import { Segmented, Toggle } from '../Segmented';
import { Sheet } from '../Sheet';
import { useCostSharing } from '../../context/CostCommunityContext';
import { Button } from '../Button';
import { useAccountScope } from './useAccountScope';
import { SettingsDisclosure } from './SettingsDisclosure';
import { measurementAvailable } from '../../lib/monitoring/usage';
import { useSettingsSave } from './useSettingsSave';

const THEMES: { value: ThemeSetting; label: string }[] = [
  { value: 'system', label: 'לפי המכשיר' }, { value: 'light', label: 'בהיר' }, { value: 'dark', label: 'כהה' },
];
const UNITS: { value: Units; label: string }[] = [
  { value: 'kmPerLiter', label: 'ק״מ לליטר' }, { value: 'litersPer100', label: 'ליטר ל-100 ק״מ' },
];
export function AccountDisplay() {
  const { settings } = useData();
  const { theme, accent, accentId, accents, resolvedTheme } = useTheme();
  const save = useSettingsSave();
  const [accentOpen, setAccentOpen] = useState(false);
  return <>
    <section className="account-section" aria-labelledby="account-look-heading" data-testid="account-display">
      <h2 id="account-look-heading" className="account-section-title">מראה</h2>
      <div className="tm-group">
        <div className="settings-choice-row" data-testid="account-theme"><h3>ערכת תצוגה</h3>
          <Segmented value={theme} ariaLabel="מראה" options={THEMES} onChange={value => save({ theme: value })} />
        </div>
        <GroupRow testId="account-accent" icon={<PaletteIcon />} title="צבע הדגשה" value={accent.label} onClick={() => setAccentOpen(true)}>
          <span className="account-accent-preview" aria-hidden="true" />
        </GroupRow>
      </div>
    </section>
    <section className="account-section" aria-labelledby="account-units-heading">
      <h2 id="account-units-heading" className="account-section-title">יחידות</h2>
      <div className="tm-group"><div className="settings-choice-row" data-testid="account-units"><h3>צריכת דלק</h3>
        <Segmented value={settings.units} ariaLabel="יחידת צריכה" options={UNITS} onChange={units => save({ units })} />
      </div></div>
    </section>
    <div className="tm-group settings-display-sample"><span className="settings-sample-gauge" aria-hidden="true" /><div>
      <strong>תצוגה לדוגמה</strong><small>צריכה ממוצעת · {settings.units === 'litersPer100' ? <><bdi>6.8</bdi> ליטר ל-100 ק״מ</> : <><bdi>14.8</bdi> ק״מ לליטר</>}</small>
    </div></div>
    <Sheet open={accentOpen} onClose={() => setAccentOpen(false)} title="צבע">
      <div className="account-accent-grid">
        {accents.map(option => <button key={option.id} type="button" aria-pressed={accentId === option.id}
          data-testid={`accent-${option.id}`} className="account-accent-choice"
          onClick={() => { save({ accentColor: option.id, customAccent: null }); }}>
          <span className="account-accent-swatch" style={{ background: resolvedTheme === "dark" ? option.dark : option.light }}>
            {accentId === option.id ? <CheckIcon size={20} /> : null}
          </span>
          <span>{option.label}</span>
        </button>)}
      </div>
    </Sheet>
  </>;
}

export function AccountQuickEntry() {
  const { settings } = useData();
  const save = useSettingsSave();
  return <section className="account-section">
    <h2 className="account-section-title">הזנת תדלוק</h2>
    <div className="tm-group"><SettingsDisclosure label="איך נפתחת המצלמה" content={<p>המצלמה נפתחת בתדלוק חדש לרכב עם דלק. אפשר לעבור להזנה ידנית. טעינה לרכב חשמלי נשארת ידנית.</p>}>{trigger =>
      <GroupRow testId="account-quick-scan" icon={<CameraIcon />} title="פתיחת מצלמה בלחיצה על תדלקתי">
        {trigger}<Toggle checked={settings.quickEntry === true} ariaLabel="כפתור תדלקתי פותח מצלמה"
          onChange={quickEntry => save({ quickEntry }, 'העדפת התדלוק לא נשמרה')} />
      </GroupRow>}</SettingsDisclosure></div>
  </section>;
}

export function AccountPrivacy() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();
  const { settings, updateSettings, benchmarkWithdrawal, retryBenchmarkWithdrawal } = useData();
  const captureScope = useAccountScope(user?.uid);
  const save = useSettingsSave();
  const [sheet, setSheet] = useState<'sharing' | 'cost-sharing' | null>(null);
  const cost = useCostSharing();
  const [costBusy, setCostBusy] = useState(false);
  return <>
    {measurementAvailable && <section className="account-section" aria-labelledby="account-measurement-heading">
      <h2 id="account-measurement-heading" className="account-section-title">מדידת שימוש וביצועים</h2>
      <div className="tm-group"><SettingsDisclosure label="מה כולל שיתוף נתוני שימוש" content={<p>נשלחים ל־Google שלבי כניסה, הוספת רכב, שמירה וסנכרון, זמני ביצוע ופרטי מכשיר טכניים. אפשר לכבות בכל עת.</p>}>{trigger => <DeviceMeasurementSetting info={trigger}/>}</SettingsDisclosure></div>
    </section>}
    <section className="account-section" aria-labelledby="account-community-heading">
      <h2 id="account-community-heading" className="account-section-title">השוואה לנהגים</h2>
      <div className="tm-group">
        <GroupRow testId="account-comparison-sharing" icon={<UsersIcon />} title="שיתוף סיכום דלק להשוואה">
          <button type="button" className="settings-info" aria-label="מה משותף בהשוואה" aria-haspopup="dialog" onClick={() => setSheet("sharing")}><InfoIcon size={18} /></button>
          <Toggle checked={settings.shareBenchmarks !== false} ariaLabel="שיתוף סיכום דלק להשוואה"
            onChange={shareBenchmarks => save({ shareBenchmarks }, "שינוי השיתוף לא נשמר")} />
        </GroupRow>
        <GroupRow testId="account-cost-sharing" icon={<UsersIcon />} title="שיתוף סיכום עלות הרכב">
          <button type="button" className="settings-info" aria-label="מה משותף בסיכום העלות" aria-haspopup="dialog" onClick={() => setSheet("cost-sharing")}><InfoIcon size={18} /></button>
          <Toggle checked={settings.shareTcoBenchmarks === true} ariaLabel="שיתוף סיכום עלות הרכב"
            onChange={next => next ? setSheet("cost-sharing") : save({ shareTcoBenchmarks: false }, "שינוי שיתוף העלות לא נשמר")} />
        </GroupRow>
      </div>
      {settings.shareTcoBenchmarks !== true ? <p role="status" className="account-note" data-testid="cost-sharing-withdrawal">
        {cost.withdrawal === "done" ? "שיתוף העלות כבוי. סיכומי העלות הוסרו מהשרת."
          : cost.withdrawal === "error" ? "שיתוף העלות כבוי במכשיר. הסרת הסיכומים מהשרת טרם אושרה."
            : "שיתוף העלות כבוי במכשיר. ממתינים לאישור הסרת הסיכומים מהשרת…"}
        {cost.withdrawal === "error" ? <button type="button" className="account-text-action" onClick={cost.retry}>ניסיון חוזר</button> : null}
      </p> : <p role="status" className="account-note" data-testid="cost-sharing-publication">
        {cost.publication === "error" ? <>סיכום העלות לא עודכן בשרת. <button type="button" className="account-text-action" onClick={cost.retry}>ניסיון חוזר</button></>
          : "סיכום עלות חיובי משותף רק כשהרישומים מלאים ומסונכרנים. פרטים חסרים אינם משותפים."}
      </p>}
      {settings.shareBenchmarks === false ? <p role="status" className="account-note">
        {benchmarkWithdrawal === "done" ? "שיתוף הדלק כבוי. סיכומי הדלק הוסרו מהשרת."
          : benchmarkWithdrawal === "error" ? "הסרת סיכומי הדלק עדיין לא אושרה. נדרש חיבור לשרת."
            : "ממתינים לאישור הסרת סיכומי הדלק מהשרת…"}
        {benchmarkWithdrawal === "error" ? <button type="button" className="account-text-action" onClick={retryBenchmarkWithdrawal}>ניסיון חוזר</button> : null}
      </p> : null}
    </section>

    <section className="account-section"><h2 className="account-section-title">מידע משפטי</h2><div className="tm-group">
      <GroupRow icon={<DocumentIcon />} title="מדיניות פרטיות" onClick={() => navigate('/legal/privacy', { state: { accountReturn: 'privacy' } })} />
      <GroupRow icon={<DocumentIcon />} title="תנאי שימוש" onClick={() => navigate('/legal/terms', { state: { accountReturn: 'privacy' } })} />
    </div></section>
    <Sheet open={sheet === "cost-sharing"} onClose={() => setSheet(null)} title="שיתוף סיכום עלות הרכב">
      <div className="account-sheet-stack" data-testid="cost-sharing-consent">
        <p>השיתוף הזה נפרד משיתוף נתוני הדלק וכבוי כברירת מחדל.</p>
        <p>רק סיכום עלות חיובי ומלא ישותף. הוא יכלול עלות חודשית כוללת של הרכב, דגם, סוג דלק ומספר חודשים בחישוב. פירוט הוצאות, חשבוניות, פרטי ביטוח, שם, מייל ולוחית רישוי אינם משותפים.</p>
        <p>לסיכום יש מזהה חשבון ורכב ומועד עדכון. משתמשים מחוברים יכולים לקרוא אותו ולקשר בין עדכונים של אותו חשבון.</p>
        <p>כיבוי השיתוף מסיר את סיכומי העלות מכל הרכבים לאחר אישור השרת. ההשוואה מוצגת רק מול ארבעה נהגים אחרים לפחות עם אותו דגם וסוג דלק.</p>
        {settings.shareTcoBenchmarks !== true ? <Button full disabled={costBusy} onClick={() => {
          const current = captureScope(); setCostBusy(true);
          void updateSettings({ shareTcoBenchmarks: true }).then(() => { if (current()) setSheet(null); }, () => {
            if (current()) showToast({ tone: "error", title: "שיתוף העלות לא הופעל", detail: "בדקו את החיבור ונסו שוב" });
          }).finally(() => { if (current()) setCostBusy(false); });
        }}>אישור והפעלת שיתוף עלות</Button> : null}
        <Button full variant="secondary" onClick={() => setSheet(null)}>סגירה</Button>
      </div>
    </Sheet>
    <Sheet open={sheet === "sharing"} onClose={() => setSheet(null)} title="השוואה לנהגים">
      <div className="account-sheet-stack">
        <p>שיתוף הדלק כולל דגם ושנה, סוג דלק, צריכה ממוצעת, מספר המקטעים ומחיר ממוצע לליטר. שיתוף העלות הכוללת מופעל בנפרד.</p>
        <p>שם, מייל, מספר רישוי, קילומטראז׳, מועדי התדלוקים ותחנות אינם משותפים.</p>
        <p>לסיכום יש מזהה חשבון ורכב ומועד עדכון. משתמשים מחוברים יכולים לקרוא אותו ולקשר בין עדכונים של אותו חשבון.</p>
        <p>כיבוי שיתוף הדלק מבקש להסיר את סיכומי הדלק של כל הרכבים. האישור מוצג רק לאחר שהשרת מאשר את ההסרה.</p>
      </div>
    </Sheet>
  </>;
}
