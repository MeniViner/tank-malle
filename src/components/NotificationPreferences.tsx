import { useId, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useAccountScope } from './account/useAccountScope';
import { SETTINGS_SURFACE_STATE } from '../lib/accountRoutes';
import { useNavigate } from 'react-router-dom';
import { useData } from '../context/DataContext';
import { notificationPreferences, REMINDER_LEAD_DAYS, REMINDER_LEAD_KM, DAY_REMINDER_FIELDS, KM_REMINDER_FIELDS, DAY_REMINDER_LABELS, KM_REMINDER_LABELS, type NotificationPreferenceField } from '../lib/vehicle/notificationPreferences';
import { Sheet } from './Sheet';
import { Toggle } from './Segmented';
import { GroupRow } from './DesignPrimitives';
import { NumericText } from './Fmt';
import { ArchiveIcon, CheckIcon, InfoIcon } from './icons';
import { PushNotificationsSection } from './PushNotificationsSection';

function ThresholdPicker({ label, lockLast, hintId, options }: { label: string; lockLast: boolean; hintId: string; options: {label:string; selected:boolean; toggle:()=>void}[] }) {
  return <div className="tm-segmented settings-thresholds" role="group" aria-label={label} aria-describedby={hintId}>
    {options.map(({label, selected, toggle}) => <button type="button" className="tm-segment" key={label}
      aria-label={label} aria-pressed={selected} aria-disabled={selected && lockLast ? true : undefined}
      onClick={() => { if (!selected || !lockLast) toggle(); }}>
      {selected && <CheckIcon size={12} aria-hidden="true"/>}<NumericText>{label}</NumericText>
    </button>)}
  </div>;
}
export function NotificationSettings({ showInbox = true }: { showInbox?: boolean } = {}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { settings, pendingNotificationPreferences, toggleNotificationPreference } = useData();
  const prefs = notificationPreferences({ ...settings, ...pendingNotificationPreferences });
  const lockLast = prefs.days.length + prefs.km.length === 1;
  const switchId = useId();
  const reminderHint = useId();
  const capture = useAccountScope(user?.uid);
  const [preferenceFailure, setPreferenceFailure] = useState(false);
  const togglePreference = (field: NotificationPreferenceField) => {
    const current = capture();
    setPreferenceFailure(false);
    void toggleNotificationPreference(field).catch(() => { if (current()) setPreferenceFailure(true); });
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
      ] as const).map(([key,label,checked,testId,subtitle])=><GroupRow key={key} title={label} subtitle={subtitle} testId={testId} labelFor={`${switchId}-${key}`}>
        <Toggle id={`${switchId}-${key}`} ariaLabel={label} checked={checked} onChange={()=>togglePreference(key)}/>
      </GroupRow>)}</div>
    </section>
    <section className="account-section" aria-labelledby="settings-notification-lead">
      <h2 id="settings-notification-lead" className="account-section-title">מתי להתריע</h2>
      <div className="tm-group">
        <div className="settings-choice-row"><h3>זמן לפני טיפול</h3><ThresholdPicker hintId={reminderHint} lockLast={lockLast} label="זמן התראה מראש" options={REMINDER_LEAD_DAYS.map((v,i)=>({label:DAY_REMINDER_LABELS[i],selected:prefs.days.includes(v),toggle:()=>togglePreference(DAY_REMINDER_FIELDS[i])}))}/></div>
        <div className="settings-choice-row"><h3>מרחק לפני טיפול</h3><ThresholdPicker hintId={reminderHint} lockLast={lockLast} label="מרחק התראה מראש" options={REMINDER_LEAD_KM.map((v,i)=>({label:KM_REMINDER_LABELS[i],selected:prefs.km.includes(v),toggle:()=>togglePreference(KM_REMINDER_FIELDS[i])}))}/></div>
      </div>
      {preferenceFailure && <p className="account-error" role="alert">ההעדפה לא נשמרה. בדקו את החיבור ונסו שוב.</p>}
      <p className="account-note settings-reminder-example">אפשר לבחור למשל שבוע מראש וגם 500 ק״מ לפני הטיפול. לביטול בחירה, הקישו עליה שוב.</p>
      <p id={reminderHint} className="settings-reminder-minimum" data-testid="reminder-minimum">
        <InfoIcon size={16} aria-hidden="true" />
        <span>לפחות אפשרות אחת נשארת פעילה.</span>
      </p>
    </section>
  </>;
}

/** Legacy host; the routed settings screen reuses the same controls. */
export function NotificationPreferences({open,onClose}:{open:boolean;onClose:()=>void}) {
  return <Sheet open={open} onClose={onClose} title="העדפות התראות"><div className="account-sheet-stack">{open && <NotificationSettings showInbox={false}/>}</div></Sheet>;
}
