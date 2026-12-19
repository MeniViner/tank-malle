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
