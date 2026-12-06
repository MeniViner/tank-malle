import { useEffect, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { nativeBuild } from '../../lib/native/platform';
import { useTripSnapshot } from '../../lib/native/trips';
import { Toggle } from '../Segmented';
import { GroupRow } from '../DesignPrimitives';
import { useAccountScope } from './useAccountScope';

const car = registerPlugin<{
  entryReminder(args: {scope: string; enabled?: boolean}): Promise<{enabled: boolean}>;
}>('CarDashboard');

export function CarEntryReminderSetting({ reminders }: {reminders: boolean}) {
  const { user } = useAuth();
  const { activeVehicle, demo } = useData();
  if (!nativeBuild || Capacitor.getPlatform() !== 'android' || !Capacitor.isPluginAvailable('CarDashboard')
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
    void car.entryReminder({scope}).then(result => {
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
      const result = await car.entryReminder({scope, enabled: checked});
      if (current()) setEnabled(result.enabled);
    } catch {
      if (current()) setError('ההעדפה לא נשמרה. אפשר לנסות שוב.');
    } finally { if (current()) setBusy(false); }
  }
  return <>
    <GroupRow title="תזכורת בטלפון בכניסה לרכב">
      <Toggle ariaLabel="תזכורת בטלפון בכניסה לרכב" checked={reminders && enabled === true}
        disabled={busy || !reminders || enabled === null} onChange={checked => void change(checked)} />
    </GroupRow>
    <p className="account-note">תזכורת אחת ביום לרכב הנבחר, כשיש טיפול, טסט או ביטוח שמתקרבים.
      היא נבדקת בחיבור כשמדידת נסיעות פעילה, וגם בפתיחת טנק מלא במסך הרכב.</p>
    {error && <p className="account-note" role="alert">{error}</p>}
  </>;
}
