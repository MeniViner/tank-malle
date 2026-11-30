import categories from '../../../android/app/src/main/res/raw/notification_categories.json';
import type { PushMessage } from './run';

export { categories };
export type ReminderCategory = 'inspection' | 'mandatory' | 'coverage' | 'maintenance';
export type PushCategory = ReminderCategory | 'price' | 'summary' | 'monthly';

export function webPushPayload(message: PushMessage) {
  const { category, title, body, url, tag } = message;
  const fallback = categories[category === 'monthly' ? 'summary' : category];
  return { category, title, body, url, tag, categoryTitle: fallback.title, categoryBody: fallback.body };
}

export function nativePushPayload(uid: string, message: PushMessage) {
  // Fuel prices and the month-only invitation are public. Personal amounts and titles stay inside the app.
  const { title, body } = message.category === 'price' || message.category === 'monthly' ? message : categories[message.category];
  return {
    uid, route: message.url, event: message.tag, category: message.category === 'monthly' ? 'summary' : message.category, title, body,
    // Installed 1.11.11 builds 23/24 read display text only from these two legacy fields.
    priceTitle: title, priceBody: body,
  };
}
