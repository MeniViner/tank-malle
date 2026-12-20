export const ACCOUNT_HUB = '/account';
export const SETTINGS_CATEGORIES = [
  ['profile', 'החשבון שלי'], ['display', 'תצוגה'], ['vehicle', 'רכב ותדלוק'],
  ['android-auto', 'Android Auto'], ['notifications', 'התראות'], ['data', 'הנתונים שלי'],
  ['privacy', 'פרטיות'], ['about', 'עזרה ואודות'],
] as const;
export type SettingsCategory = typeof SETTINGS_CATEGORIES[number][0];
export const settingsRoute = (id: SettingsCategory) => `${ACCOUNT_HUB}/${id}` as const;
export function accountCategory(pathname: string): SettingsCategory | null {
  const current = pathname.replace(/\/+$/, '');
  return SETTINGS_CATEGORIES.find(([id]) => settingsRoute(id) === current)?.[0] ?? null;
}
export function accountCategoryName(id: SettingsCategory) {
  return SETTINGS_CATEGORIES.find(([key]) => key === id)![1];
}

export const ACCOUNT_ACTIVITY = '/account/profile?sheet=activity';
export const ACTIVITY_RETURN_STATE = { accountReturn: 'activity' } as const;
export const ACTIVITY_BACK_LABEL = 'חזרה לפעילות שלי';
export function isActivityDestination(pathname: string, state: unknown) {
  const origin = state && typeof state === 'object' && 'accountReturn' in state ? state.accountReturn : null;
  return origin === ACTIVITY_RETURN_STATE.accountReturn && ['/history', '/vehicle', '/settings/vehicles'].includes(pathname);
}

export const SETTINGS_SURFACE_STATE = { fromSettingsSurface: true } as const;
/** Pushed settings surfaces use solid colors. The regular Home/Vehicle/Journal tabs keep their design. */
export function isSettingsSurface(pathname: string, search = '', state?: unknown) {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (/^\/(account|settings|legal)(?:\/|$)/.test(path) || path.startsWith('/vehicle/edit/') || path === '/feedback') return true;
  if (path === '/vehicle' && new URLSearchParams(search).get('tab') === 'prefs') return true;
  if (isActivityDestination(path, state)) return true;
  const fromSettings = state && typeof state === 'object' && 'fromSettingsSurface' in state && state.fromSettingsSurface === true;
  return !!fromSettings && ['/vehicles/new', '/notifications', '/drive-stop', '/admin'].includes(path);
}
