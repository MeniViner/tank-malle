import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useAccountScope } from './account/useAccountScope';
import { SETTINGS_SURFACE_STATE } from '../lib/accountRoutes';
import { useNavigate } from 'react-router-dom';
import { useData } from '../context/DataContext';
import { notificationPreferences, REMINDER_LEAD_DAYS, REMINDER_LEAD_KM, DAY_REMINDER_FIELDS, KM_REMINDER_FIELDS, DAY_REMINDER_LABELS, KM_REMINDER_LABELS, type ReminderThresholdField } from '../lib/vehicle/notificationPreferences';
import { Sheet } from './Sheet';
import { Toggle } from './Segmented';
import { GroupRow } from './DesignPrimitives';
import { NumericText } from './Fmt';
import { ArchiveIcon, CheckIcon } from './icons';
import { PushNotificationsSection } from './PushNotificationsSection';
import { useSettingsSave } from './account/useSettingsSave';

function ThresholdPicker({ label, options }: { label: string; options: {label:string; selected:boolean; toggle:()=>void}[] }) {
  return <div className="tm-segmented settings-thresholds" role="group" aria-label={label}>
    {options.map(({label, selected, toggle}) => <button type="button" className="tm-segment" key={label}
      aria-label={label} aria-pressed={selected} onClick={toggle}>
      {selected && <CheckIcon size={12} aria-hidden="true"/>}<NumericText>{label}</NumericText>
    </button>)}
  </div>;
}
export function NotificationSettings({ showInbox = true }: { showInbox?: boolean } = {}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { settings, pendingReminderThresholds, toggleReminderThreshold } = useData();
  const prefs = notificationPreferences({ ...settings, ...pendingReminderThresholds });
  const save = useSettingsSave();
  const capture = useAccountScope(user?.uid);
  const [thresholdFailure, setThresholdFailure] = useState(false);
  const toggleThreshold = (field: ReminderThresholdField) => {
    const current = capture();
    setThresholdFailure(false);
    void toggleReminderThreshold(field).catch(() => { if (current()) setThresholdFailure(true); });
  };
  return <>
    <section className="account-section" aria-labelledby="settings-device-notifications">
      <h2 id="settings-device-notifications" className="account-section-title">במכשיר הזה</h2>
      <div className="tm-group">
        <PushNotificationsSection compact />
        {showInbox && <GroupRow testId="account-all-notifications" icon={<ArchiveIcon/>} title="כל ההתראות" onClick={() => navigate('/notifications', {state:SETTINGS_SURFACE_STATE})}/>}
      </div>
    </section>
    <section className="account-section" aria-labelledby="settings-inbox-notifications">
      <h2 id="settings-inbox-notifications" className="account-section-title">מה לקבל</h2>
      <div className="tm-group">{([
        ['reminderNotifications','טסט, ביטוח וטיפולים',prefs.reminders,'account-reminder-notifications','באפליקציה וגם במכשירים שנרשמו לקבלה'],
        ['priceNotifications','שינויים במחיר הדלק',prefs.prices,'account-price-notifications','הודעות מחיר, לפי סוג הדלק ותמיכת המכשיר'],
        ['issueNotifications','תקלות חשובות',prefs.issues,'account-issue-notifications','ברשימת ההתראות באפליקציה'],
        ['syncNotifications','שינויים שלא הסתנכרנו',prefs.sync,'account-sync-notifications','ברשימת ההתראות באפליקציה'],
      ] as const).map(([key,label,checked,testId,subtitle])=><GroupRow key={key} title={label} subtitle={subtitle} testId={testId}>
        <Toggle ariaLabel={label} checked={checked} onChange={value=>save({[key]:value})}/>
      </GroupRow>)}</div>
    </section>
    <section className="account-section" aria-labelledby="settings-notification-lead">
      <h2 id="settings-notification-lead" className="account-section-title">מתי להתריע</h2>
      <div className="tm-group">
        <div className="settings-choice-row"><h3>זמן לפני טיפול</h3><ThresholdPicker label="זמן התראה מראש" options={REMINDER_LEAD_DAYS.map((v,i)=>({label:DAY_REMINDER_LABELS[i],selected:prefs.days.includes(v),toggle:()=>toggleThreshold(DAY_REMINDER_FIELDS[i])}))}/></div>
        <div className="settings-choice-row"><h3>מרחק לפני טיפול</h3><ThresholdPicker label="מרחק התראה מראש" options={REMINDER_LEAD_KM.map((v,i)=>({label:KM_REMINDER_LABELS[i],selected:prefs.km.includes(v),toggle:()=>toggleThreshold(KM_REMINDER_FIELDS[i])}))}/></div>
      </div>
      {thresholdFailure && <p className="account-error" role="alert">הסף לא נשמר. בדקו את החיבור ונסו שוב.</p>}
      <p className="account-note">אפשר לבחור כמה ספים או לבטל בחירה בלחיצה נוספת. התראת מרחק מתבססת על קריאת ק״מ עדכנית. תזכורות טסט וביטוח לא משתנות.</p>
    </section>
  </>;
}

/** Legacy host; the routed settings screen reuses the same controls. */
export function NotificationPreferences({open,onClose}:{open:boolean;onClose:()=>void}) {
  return <Sheet open={open} onClose={onClose} title="העדפות התראות"><div className="account-sheet-stack">{open && <NotificationSettings showInbox={false}/>}</div></Sheet>;
}
