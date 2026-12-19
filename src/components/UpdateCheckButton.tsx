import { useState } from 'react';
import { CheckIcon, InfoIcon, RefreshIcon } from './icons';
import { checkAppUpdate, type UpdateCheck, type UpdateCheckResult } from '../lib/appUpdates';
import { APP_VERSION, BUILD_COMMIT, BUILD_DIRTY } from '../lib/version';

const RESULT: Record<UpdateCheck, string> = {
  available: 'גרסה חדשה זמינה — לחצו על רענון בהודעה.',
  current: 'לא נמצא עדכון חדש.',
  offline: 'חזרו לחיבור לאינטרנט כדי לבדוק עדכון.',
  error: 'לא ניתן לבדוק עדכון כרגע. אפשר לנסות שוב.',
};
export function UpdateCheckButton({ compact = false }: { compact?: boolean } = {}) {
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<UpdateCheckResult | null>(null);
  return <div className={compact ? "settings-update-result" : "flex flex-col items-center"}>
    <button type="button" disabled={checking} aria-busy={checking || undefined}
      className={compact ? "settings-check-update" : "min-h-10 px-3 text-[13px] font-semibold text-ink underline underline-offset-4 disabled:opacity-50"}
      onClick={async () => {
        setChecking(true); setResult(null);
        try { setResult(await checkAppUpdate({ version: APP_VERSION, commit: BUILD_COMMIT, dirty: BUILD_DIRTY })); }
        catch { setResult({status:'error'}); }
        finally { setChecking(false); }
      }}>
      {compact && <RefreshIcon size={15} aria-hidden="true"/>}{checking ? 'בודקים עדכון…' : 'בדיקת עדכון'}
    </button>
    <p role="status" data-update-state={result?.status} className={compact ? "settings-update-status" : "px-3 text-center text-[13px] text-muted"}>
      {compact && result ? result.status === 'current' ? <CheckIcon size={15} aria-hidden="true"/> : <InfoIcon size={15} aria-hidden="true"/> : null}
      {result ? RESULT[result.status] : ''}
    </p>
  </div>;
}
