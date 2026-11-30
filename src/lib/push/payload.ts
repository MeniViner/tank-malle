import categories from '../../../android/app/src/main/res/raw/notification_categories.json';
import type { PushMessage } from './run';

export { categories };
export type ReminderCategory = 'inspection' | 'mandatory' | 'coverage' | 'maintenance';
export type PushCategory = ReminderCategory | 'price' | 'summary';

export function webPushPayload(message: PushMessage) {
  const { category, title, body, url, tag } = message;
  return { category, title, body, url, tag, categoryTitle: categories[category].title, categoryBody: categories[category].body };
}

export function nativePushPayload(uid: string, message: PushMessage) {
  // Only official fuel prices are public. Keep vehicle names, custom plan titles and due dates off FCM.
  const { title, body } = message.category === 'price' ? message : categories[message.category];
  return {
    uid, route: message.url, event: message.tag, category: message.category, title, body,
    // Installed 1.11.11 builds 23/24 read display text only from these two legacy fields.
    priceTitle: title, priceBody: body,
  };
}
