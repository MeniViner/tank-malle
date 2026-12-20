import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import type { UserSettings } from '../../lib/types';
import { useAccountScope } from './useAccountScope';

export function useSettingsSave() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { updateSettings } = useData();
  const captureScope = useAccountScope(user?.uid);
  return function save(patch: Partial<UserSettings>, title = "ההעדפה לא נשמרה") {
    const current = captureScope();
    void updateSettings(patch).catch(() => {
      if (current()) showToast({ tone: "error", title, detail: "בדקו את החיבור ונסו שוב" });
    });
  };
}
