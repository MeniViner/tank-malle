import { useNavigate } from 'react-router-dom';
import { useData } from '../context/DataContext';
import { notificationPreferences, REMINDER_LEAD_DAYS, REMINDER_LEAD_KM } from '../lib/vehicle/notificationPreferences';
import { Sheet } from './Sheet';
import { Segmented, Toggle } from './Segmented';
import { GroupRow } from './DesignPrimitives';
import { ArchiveIcon } from './icons';
import { PushNotificationsSection } from './PushNotificationsSection';
import { useSettingsSave } from './account/useSettingsSave';

const dayLabels = ['יום', '3 ימים', 'שבוע', 'שבועיים'];
const kmLabels = ['500 ק״מ', '1,000 ק״מ', '2,000 ק״מ'];
export function NotificationSettings({ showInbox = true }: { showInbox?: boolean } = {}) {
  const navigate = useNavigate();
  const { settings } = useData();
  const prefs = notificationPreferences(settings);
  const save = useSettingsSave();
  return <>
    <section className="account-section" aria-labelledby="settings-device-notifications">
      <h2 id="settings-device-notifications" className="account-section-title">במכשיר הזה</h2>
      <div className="tm-group">
        <PushNotificationsSection compact />
        {showInbox && <GroupRow testId="account-all-notifications" icon={<ArchiveIcon/>} title="כל ההתראות" onClick={() => navigate('/notifications')}/>}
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
        <div className="settings-choice-row"><h3>זמן לפני טיפול</h3><Segmented ariaLabel="זמן התראה מראש" value={String(prefs.leadDays)} onChange={value=>save({reminderLeadDays:Number(value)})} options={REMINDER_LEAD_DAYS.map((v,i)=>({value:String(v),label:dayLabels[i]}))}/></div>
        <div className="settings-choice-row"><h3>מרחק לפני טיפול</h3><Segmented ariaLabel="מרחק התראה מראש" value={String(prefs.leadKm)} onChange={value=>save({reminderLeadKm:Number(value)})} options={REMINDER_LEAD_KM.map((v,i)=>({value:String(v),label:kmLabels[i]}))}/></div>
      </div>
      <p className="account-note">הספים משנים מתי טיפול נחשב קרוב, לא את תאריך הטיפול. תזכורות טסט וביטוח פועלות לפי מועדי המסמכים.</p>
    </section>
  </>;
}

/** Legacy host; the routed settings screen reuses the same controls. */
export function NotificationPreferences({open,onClose}:{open:boolean;onClose:()=>void}) {
  return <Sheet open={open} onClose={onClose} title="העדפות התראות"><div className="account-sheet-stack">{open && <NotificationSettings showInbox={false}/>}</div></Sheet>;
}
