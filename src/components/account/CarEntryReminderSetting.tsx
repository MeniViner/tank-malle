import { useEffect, useState } from 'react';
import { LocalNotifications } from '@capacitor/local-notifications';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { canOfferCarEntryReminder, useTripSnapshot } from '../../lib/native/trips';
import { Toggle } from '../Segmented';
import { GroupRow } from '../DesignPrimitives';
import { useAccountScope } from './useAccountScope';
import { SettingsDisclosure } from './SettingsDisclosure';
import { BellIcon } from '../icons';
import { CarDashboard } from '../../lib/native/carDashboardPlugin';

export function CarEntryReminderSetting({ reminders }: {reminders: boolean}) {
  const { user } = useAuth();
  const { activeVehicle, demo } = useData();
  if (!canOfferCarEntryReminder()
      || !user || !activeVehicle || demo) return null;
  const scope = user.uid + '/' + activeVehicle.id;
  return <EntryToggle key={scope} scope={scope} reminders={reminders} />;
}

function EntryToggle({scope, reminders}: {scope: string; reminders: boolean}) {
  const bound = useTripSnapshot(scope).capturedAt > 0;
  const capture = useAccountScope(scope);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!bound) return;
    const current = capture();
    void CarDashboard.entryReminder({scope}).then(result => {
      if (current()) setEnabled(result.enabled);
    }).catch(() => {
      if (current()) setError('כדי להגדיר תזכורת כניסה נדרשת גרסת Android שתומכת בה.');
    });
  }, [scope, bound, capture]);

  async function change(checked: boolean) {
    const current = capture();
    setBusy(true);
    setError('');
    try {
      if (checked) {
        const permission = await LocalNotifications.requestPermissions();
        if (!current()) return;
        if (permission.display !== 'granted') {
          setError('כדי לקבל התראה יש לאפשר התראות לטנק מלא בהגדרות Android.');
          return;
        }
      }
      const result = await CarDashboard.entryReminder({scope, enabled: checked});
      if (current()) setEnabled(result.enabled);
    } catch {
      if (current()) setError('ההעדפה לא נשמרה. אפשר לנסות שוב.');
    } finally { if (current()) setBusy(false); }
  }
  return <>
    <SettingsDisclosure label="איך פועלת תזכורת בכניסה לרכב" content={<p>תזכורת אחת ביום לרכב הנבחר, כשיש טיפול, טסט או ביטוח שמתקרבים. היא נבדקת בחיבור כשהמדידה פעילה, וגם בפתיחת טנק מלא במסך הרכב.</p>}>{trigger =>
      <GroupRow title="תזכורת בכניסה לרכב" icon={<BellIcon/>} subtitle={!reminders ? 'כדי להפעיל, אפשרו התראות טסט, ביטוח וטיפולים' : enabled === null && !error ? 'בודקים את ההגדרה במכשיר' : undefined}>
        {trigger}<Toggle ariaLabel="תזכורת בטלפון בכניסה לרכב" checked={reminders && enabled === true}
          disabled={busy || !reminders || enabled === null} onChange={checked => void change(checked)} />
      </GroupRow>}
    </SettingsDisclosure>
    {error && <p className="account-error settings-push-note" role="alert">{error}</p>}
  </>;
}
