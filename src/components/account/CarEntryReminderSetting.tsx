import { useEffect, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { nativeBuild } from '../../lib/native/platform';
import { Toggle } from '../Segmented';
import { GroupRow } from '../DesignPrimitives';

const car = registerPlugin<{
  entryReminder(args: {scope: string; enabled?: boolean}): Promise<{enabled: boolean}>;
}>('CarDashboard');

export function CarEntryReminderSetting({ reminders }: {reminders: boolean}) {
  const { user } = useAuth();
  const { activeVehicle, demo } = useData();
  const available = nativeBuild && Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('CarDashboard');
  const scope = available && !demo && user && activeVehicle ? user.uid + '/' + activeVehicle.id : '';
  const [value, setValue] = useState({scope: '', enabled: false});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState({scope: '', text: ''});
  useEffect(() => {
    let current = true;
    if (scope) void car.entryReminder({scope}).then(result => {
      if (current) setValue({scope, enabled: result.enabled});
    }).catch(() => {});
    return () => { current = false; };
  }, [scope]);
  if (!scope) return null;
  async function change(enabled: boolean) {
    setBusy(true);
    setError({scope, text: ''});
    try {
      if (enabled && (await LocalNotifications.requestPermissions()).display !== 'granted') {
        setError({scope, text: 'כדי לקבל התראה יש לאפשר התראות לטנק מלא בהגדרות Android.'});
        return;
      }
      const result = await car.entryReminder({scope, enabled});
      setValue({scope, enabled: result.enabled});
    } catch {
      setError({scope, text: 'ההעדפה לא נשמרה. פתחו מחדש את מסך החשבון ונסו שוב.'});
    } finally { setBusy(false); }
  }
  return <>
    <GroupRow title="תזכורת בטלפון בכניסה לרכב">
      <Toggle ariaLabel="תזכורת בטלפון בכניסה לרכב" checked={reminders && value.scope === scope && value.enabled}
        disabled={busy || !reminders || value.scope !== scope} onChange={enabled => void change(enabled)} />
    </GroupRow>
    <p className="account-note">תזכורת אחת ביום לרכב הנבחר, כשיש טיפול, טסט או ביטוח שמתקרבים.
      היא נבדקת בחיבור כשמדידת נסיעות פעילה, וגם בפתיחת טנק מלא במסך הרכב.</p>
    {error.scope === scope && error.text && <p className="account-note" role="alert">{error.text}</p>}
  </>;
}
