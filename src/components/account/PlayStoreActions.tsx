import { useState } from 'react';
import { canUsePlayStore, checkStoreUpdate, openPlayListing, type StoreUpdate } from '../../lib/native/playStore';
import { GroupRow } from '../DesignPrimitives';
import { HeartIcon, RefreshIcon } from '../icons';

type State = StoreUpdate | 'idle' | 'checking' | 'opening' | 'failed';
const messages: Record<State, string> = {
  idle: '',
  checking: 'בודקים אם יש עדכון בחנות…',
  opening: 'פותחים את החנות…',
  failed: 'לא הצלחנו לפתוח את החנות. אפשר לנסות שוב.',
  current: 'אין כרגע עדכון זמין למכשיר הזה.',
  available: 'גרסה חדשה זמינה להתקנה.',
  inProgress: 'עדכון האפליקציה כבר בתהליך.',
  unknown: 'לא הצלחנו לבדוק אם יש עדכון. אפשר לנסות שוב או לבדוק בחנות.',
};

export function PlayStoreActions() {
  const [state, setState] = useState<State>('idle');
  if (!canUsePlayStore) return null;
  const busy = state === 'checking' || state === 'opening';
  async function open() {
    setState('opening');
    setState(await openPlayListing() ? 'idle' : 'failed');
  }
  async function check() {
    setState('checking');
    setState(await checkStoreUpdate());
  }
  return <section className="account-section" aria-labelledby="account-play-title">
    <h2 id="account-play-title" className="account-section-title"><bdi>Google Play</bdi></h2>
    <div className="tm-group" aria-busy={busy}>
      <GroupRow icon={<HeartIcon />} testId="account-play-rate" title="דירוג האפליקציה בחנות"
        onClick={() => void open()} disabled={busy} />
      <GroupRow icon={<RefreshIcon />} testId="account-play-check" title="בדיקת עדכון בחנות"
        onClick={() => void check()} disabled={busy} chevron={false} />
    </div>
    <p className="settings-update-status" data-update-state={state === 'idle' ? undefined : state}
      role="status" aria-atomic="true">{messages[state]}</p>
    {(state === 'available' || state === 'unknown' || state === 'inProgress') &&
      <button type="button" className="settings-check-update" data-testid="account-play-open" onClick={() => void open()}>
        {state === 'available' ? 'להתקנת העדכון בחנות' : 'פתיחה בחנות'}
      </button>}
  </section>;
}
